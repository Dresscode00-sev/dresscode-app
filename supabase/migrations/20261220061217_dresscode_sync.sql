-- Dress Code: قاعدة البيانات على Supabase
-- بتترفع على المشروع بـ: npx supabase db push
--
-- الفكرة:
-- - محل واحد بس في المشروع ده (shop). أول حساب يعمله بيبقى صاحبة المحل.
-- - كل موظفة ليها حساب على السيرفر (members) بنفس الصلاحيات اللي صاحبة المحل اختارتها في البرنامج.
-- - كل البيانات في جدول واحد (records): نوعها (store) + رقمها (id) + البيانات (data).
-- - السيرفر نفسه هو اللي بيمنع: اللي ملهاش صلاحية متقدرش تكتب، حتى لو حاولت من برة البرنامج.
-- - تمن الشرا (dcost) محدش يقراه غير اللي معاها صلاحيته.
-- - السجل (log) بيتكتب بس، محدش يقدر يعدّله أو يمسحه.
-- - صور البطايق بتوصل للسيرفر متشفرة من الجهاز، والسيرفر نفسه ميقدرش يفتحها.

create table if not exists public.shop (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner uuid not null references auth.users on delete restrict,
  created_at timestamptz not null default now(),
  -- محل واحد بس في المشروع
  singleton boolean not null default true unique check (singleton)
);

create table if not exists public.members (
  user_id uuid primary key references auth.users on delete cascade,
  shop_id uuid not null references public.shop on delete cascade,
  staff_id text not null,
  role text not null check (role in ('owner', 'staff')),
  perms text[] not null default '{}',
  active boolean not null default true,
  kind text not null default 'pin' check (kind in ('email', 'pin')),
  created_at timestamptz not null default now()
);
create index if not exists members_shop on public.members (shop_id);

create sequence if not exists public.records_seq;
create table if not exists public.records (
  shop_id uuid not null references public.shop on delete cascade,
  store text not null,
  id text not null,
  data jsonb,
  deleted boolean not null default false,
  seq bigint not null default nextval('public.records_seq'),
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid(),
  primary key (shop_id, store, id)
);
create index if not exists records_pull on public.records (shop_id, seq);

-- كل تعديل بياخد رقم جديد، عشان الأجهزة التانية تعرف تجيب اللي اتغير بس
create or replace function public.records_touch() returns trigger language plpgsql as $$
begin
  new.seq := nextval('public.records_seq');
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;
drop trigger if exists records_touch on public.records;
create trigger records_touch before insert or update on public.records for each row execute function public.records_touch();

-- ---------- الصلاحيات ----------
create or replace function public.my_shop() returns uuid language sql stable security definer set search_path = public as $$
  select shop_id from members where user_id = auth.uid() and active
$$;
create or replace function public.my_role() returns text language sql stable security definer set search_path = public as $$
  select role from members where user_id = auth.uid() and active
$$;
create or replace function public.can(p text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from members where user_id = auth.uid() and active and (role = 'owner' or p = any (perms)))
$$;
create or replace function public.can_any(ps text[]) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from members where user_id = auth.uid() and active and (role = 'owner' or perms && ps))
$$;

create or replace function public.can_read(st text) returns boolean language sql stable as $$
  select case st when 'dcost' then public.can('dress.cost') else public.my_shop() is not null end
$$;

create or replace function public.can_write(st text, k text, del boolean) returns boolean language sql stable as $$
  select case st
    when 'dresses'   then case when del then public.can('dress.delete') else public.can_any('{dress.edit,dress.status}') end
    when 'dcost'     then public.can('dress.cost')
    when 'photos'    then case when del then public.can_any('{dress.edit,dress.delete}') else public.can('dress.edit') end
    when 'bookings'  then public.can_any('{booking.create,booking.edit,booking.handover,booking.pay,booking.cancel}')
    when 'payments'  then public.can_any('{booking.create,booking.pay,booking.cancel,booking.handover,money.expense,money.withdraw}')
    when 'customers' then case when del then public.can('customer.delete') else public.can_any('{customer.edit,booking.create}') end
    when 'idcards'   then case when del then public.can_any('{id.view,customer.delete}') else public.can('id.add') end
    when 'log'       then not del
    when 'meta'      then case k
      when 'staff' then public.my_role() = 'owner'
      when 'vault' then public.my_role() = 'owner'
      when 'settings' then public.can('settings')
      when 'drawerCounts' then public.can('money.count')
      when 'campaigns' then public.can('customer.campaign')
      when 'bookingSeq' then public.can_any('{booking.create,booking.edit}')
      when 'siteDirty' then true
      when 'site' then public.can('site.edit')
      when 'visitPhoto' then public.can('site.edit')
      when 'github' then public.can('site.edit')
      when 'uploaded' then public.can('site.edit')
      when 'publishedAt' then public.can('site.edit')
      else public.my_role() = 'owner' end
    else false end
$$;

alter table public.shop enable row level security;
alter table public.members enable row level security;
alter table public.records enable row level security;

drop policy if exists shop_read on public.shop;
create policy shop_read on public.shop for select using (id = public.my_shop());

drop policy if exists members_read on public.members;
create policy members_read on public.members for select using (shop_id = public.my_shop());
drop policy if exists members_write on public.members;
create policy members_write on public.members for all
  using (shop_id = public.my_shop() and public.my_role() = 'owner')
  with check (shop_id = public.my_shop() and public.my_role() = 'owner');

drop policy if exists records_read on public.records;
create policy records_read on public.records for select using (shop_id = public.my_shop() and public.can_read(store));
drop policy if exists records_add on public.records;
create policy records_add on public.records for insert with check (shop_id = public.my_shop() and public.can_write(store, id, deleted));
drop policy if exists records_edit on public.records;
create policy records_edit on public.records for update
  using (shop_id = public.my_shop() and store <> 'log')
  with check (shop_id = public.my_shop() and public.can_write(store, id, deleted));
-- مفيش مسح نهائي من البرنامج: المسح بيبقى علامة (deleted) عشان الأجهزة التانية تعرف

-- ---------- مين يوصل للجداول ----------
-- الصفوف نفسها محمية بالقواعد اللي فوق، دي بس بتسمح للحسابات اللي داخلة توصل للجداول
revoke all on public.shop, public.members, public.records from anon;
grant select on public.shop to authenticated;
grant select, insert, update, delete on public.members to authenticated;
grant select, insert, update on public.records to authenticated;
grant usage on sequence public.records_seq to authenticated;

-- ---------- أول مرة ----------
-- صاحبة المحل بتعمل المحل. لو المحل موجود قبل كده بيرفض (محل واحد بس في المشروع).
create or replace function public.create_shop(shop_name text, owner_staff_id text) returns uuid
language plpgsql security definer set search_path = public as $$
declare sid uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if exists (select 1 from shop) then raise exception 'shop exists'; end if;
  insert into shop (name, owner) values (shop_name, auth.uid()) returning id into sid;
  insert into members (user_id, shop_id, staff_id, role, kind) values (auth.uid(), sid, owner_staff_id, 'owner', 'email');
  return sid;
end $$;
revoke all on function public.create_shop(text, text) from public, anon;
grant execute on function public.create_shop(text, text) to authenticated;

-- رقم الحجز بيطلع من السيرفر عشان جهازين ميدوش نفس الرقم
create sequence if not exists public.booking_no start 1001;
create or replace function public.next_booking_no(at_least bigint default 0) returns bigint
language plpgsql security definer set search_path = public as $$
declare n bigint;
begin
  if not public.can_any('{booking.create,booking.edit}') then raise exception 'not allowed'; end if;
  n := nextval('public.booking_no');
  if n <= at_least then perform setval('public.booking_no', at_least + 1); n := at_least + 1; end if;
  return n;
end $$;
revoke all on function public.next_booking_no(bigint) from public, anon;
grant execute on function public.next_booking_no(bigint) to authenticated;

-- ---------- التحديث الفوري بين الأجهزة ----------
do $$ begin
  alter publication supabase_realtime add table public.records;
exception when duplicate_object then null; end $$;

-- ---------- الصور ----------
-- photos: صور الفساتين (عامة أصلاً لأنها على الموقع). private: الأصول وصور البطايق المتشفرة.
insert into storage.buckets (id, name, public) values ('photos', 'photos', true) on conflict (id) do nothing;
insert into storage.buckets (id, name, public) values ('private', 'private', false) on conflict (id) do nothing;

drop policy if exists dc_photos_add on storage.objects;
create policy dc_photos_add on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = public.my_shop()::text and public.can_any('{dress.edit,site.edit}'));
drop policy if exists dc_photos_del on storage.objects;
create policy dc_photos_del on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = public.my_shop()::text and public.can_any('{dress.edit,dress.delete,site.edit}'));

drop policy if exists dc_private_read on storage.objects;
create policy dc_private_read on storage.objects for select to authenticated
  using (bucket_id = 'private' and (storage.foldername(name))[1] = public.my_shop()::text);
drop policy if exists dc_private_add on storage.objects;
create policy dc_private_add on storage.objects for insert to authenticated
  with check (bucket_id = 'private' and (storage.foldername(name))[1] = public.my_shop()::text and (
    ((storage.foldername(name))[2] = 'idcards' and public.can('id.add')) or
    ((storage.foldername(name))[2] = 'originals' and public.can('dress.edit'))));
drop policy if exists dc_private_del on storage.objects;
create policy dc_private_del on storage.objects for delete to authenticated
  using (bucket_id = 'private' and (storage.foldername(name))[1] = public.my_shop()::text and (
    ((storage.foldername(name))[2] = 'idcards' and public.can_any('{id.view,customer.delete}')) or
    ((storage.foldername(name))[2] = 'originals' and public.can_any('{dress.edit,dress.delete}'))));
