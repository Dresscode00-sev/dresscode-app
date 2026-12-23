// رقم عشوائي ثابت للجهاز ده (من غير أي أسامي): للأجهزة المتصلة، ولمعرفة أنهي كمبيوتر بيبعت الرسايل.
export const DEV = (() => { try { let d = localStorage.getItem('dc.dev'); if (!d) { d = Math.random().toString(36).slice(2, 12); localStorage.setItem('dc.dev', d); } return d; } catch { return Math.random().toString(36).slice(2, 12); } })();
