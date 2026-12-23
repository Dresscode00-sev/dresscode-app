// شاشة فيها شغل لسه متحفظش بتسجّل هنا سبب التحذير، والتنقل (main.js) بيسأل قبل ما يقفلها.
import { confirmBox } from './ui.js';
let why = null; // دالة بترجع { title, text } لو في حاجة هتضيع، أو null
export const setLeave = (f) => { why = f; };
export const leaving = () => why?.() || null;
export const askLeave = (m) => confirmBox(m.title, m.text, { ok: 'اخرجي من غير حفظ' });
