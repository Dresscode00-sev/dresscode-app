// دمج التعديلات: جهازين عدّلوا نفس السجل، كل واحد خانة. بيتقارن باللي كان قبل التعديل (base)،
// فالخانات اللي الجهاز ده غيّرها بس هي اللي بتتكتب فوق نسخة السيرفر، والباقي بيفضل زي ما التاني عمله.

// Postgres بيرتب المفاتيح على مزاجه، فالمقارنة دايماً بعد الترتيب
export const flat = (v) => JSON.stringify(v ?? null, (_k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x));
export const sameVal = (a, b) => a === b || flat(a) === flat(b);

const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const isList = (x) => Array.isArray(x) && x.every((r) => isObj(r) && r.id != null);

// صور الفستان: جهازين ضافوا صور مع بعض، الاتنين بيفضلوا. اللي اتمسح من أي ناحية بيفضل ممسوح، والترتيب ترتيبي
export function mergeIds(base, mine, theirs) {
  if (![mine, theirs].every(Array.isArray)) return mine;
  const B = new Set(base || []), M = new Set(mine), T = new Set(theirs);
  return [...mine.filter((x) => T.has(x) || !B.has(x)), ...theirs.filter((x) => !B.has(x) && !M.has(x))];
}
// سجل (حجز، فستان، عميلة): خانة خانة، من غير ما ندخل جوه الخانة نفسها (التوقيع مثلاً يا كله يا لأ)
export function mergeRec(base, mine, theirs) {
  if (!isObj(base) || !isObj(mine) || !isObj(theirs)) return mine;
  const out = { ...theirs };
  for (const k of new Set([...Object.keys(base), ...Object.keys(mine)])) {
    if (sameVal(base[k], mine[k])) continue;
    if (mine[k] === undefined) delete out[k]; else out[k] = k === 'photos' ? mergeIds(base[k], mine[k], theirs[k]) : mine[k];
  }
  return out;
}

// إعدادات وقوايم (الموظفين، عدّ الدرج، الحملات): بندخل جوه، والقوايم اللي ليها id بتتدمج سطر سطر
export function mergeDeep(base, mine, theirs) {
  if (sameVal(base, mine)) return theirs;
  if (sameVal(base, theirs)) return mine;
  if (isObj(mine) && isObj(theirs)) {
    const b = isObj(base) ? base : {}, out = {};
    for (const k of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
      const v = mergeDeep(b[k], mine[k], theirs[k]);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  if (isList(mine) && isList(theirs)) {
    const by = (l) => new Map(l.map((r) => [r.id, r]));
    const B = by(isList(base) ? base : []), M = by(mine), T = by(theirs), out = [];
    // اللي اتمسح من أي ناحية بيفضل ممسوح
    for (const r of theirs) { if (M.has(r.id)) out.push(mergeDeep(B.get(r.id), M.get(r.id), r)); else if (!B.has(r.id)) out.push(r); }
    mine.forEach((r, i) => { if (!T.has(r.id) && !B.has(r.id)) out.splice(Math.min(i, out.length), 0, r); });
    return out;
  }
  return mine;
}
