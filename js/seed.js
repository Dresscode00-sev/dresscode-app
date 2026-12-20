// نسخة أولى من محتوى الموقع، البرنامج بيبدأ منها وبعد كده هو المصدر.
export const SITE = {
  "brand": {
    "name": "Dress Code",
    "tagline": "فساتين زفاف · سواريه · خطوبة",
    "whatsapp": "",
    "phone": "",
    "address": "[عنوان المحل]",
    "hours": "[مواعيد الشغل]",
    "mapUrl": "",
    "social": { "facebook": "", "instagram": "", "tiktok": "" },
    "visitImage": null
  },
  "theme": {
    "plum": "#2E1230",
    "plum2": "#3A1838",
    "rose": "#C2416B",
    "gold": "#E3BE73",
    "blush": "#F6DDE3",
    "ivory": "#FBF6F1",
    "ink": "#24131F",
    "fontDisplay": "El Messiri",
    "fontBody": "Tajawal",
    "fontLogo": "Playfair Display",
    "fontAccent": "Aref Ruqaa"
  },
  "settings": {
    "showPrices": false,
    "introCurtain": true,
    "sparkles": true,
    "customCursor": true
  },
  "promo": {
    "visible": false,
    "text": "خصم 15% على فساتين الخطوبة لحد آخر الشهر",
    "from": "2026-12-20",
    "to": "2026-12-31"
  },
  "sections": [
    { "id": "hero", "visible": true },
    { "id": "dresses", "visible": true },
    { "id": "how", "visible": true },
    { "id": "reviews", "visible": true },
    { "id": "visit", "visible": true }
  ],
  "texts": {
    "nav.dresses": "الفساتين",
    "nav.how": "إزاي تحجزي",
    "nav.visit": "زورينا",
    "nav.whatsapp": "كلمينا واتساب",
    "nav.tiktok": "تابعينا على تيك توك",
    "hero.kicker": "لليلة اللي مش هتتكرر",
    "hero.title": "فستان أحلامك مستنيكي هنا",
    "hero.text": "فساتين زفاف وسواريه وخطوبة، إيجار وبيع. اختاري تاريخ مناسبتك، وهنقولك على طول إيه الفساتين المتاحة ليكي.",
    "hero.search": "شوفي المتاح",
    "dresses.kicker": "المجموعة",
    "dresses.title": "اختاري فستانك",
    "dresses.ask": "اسألي على الفستان",
    "dresses.askOther": "اسألي على تاريخ تاني",
    "viewer.availTitle": "الأيام المتاحة",
    "viewer.availHint": "الفستان بيتأجر لأكتر من عروسة، والأيام المحجوزة بس هي اللي مقفولة. دوسي على يوم مناسبتك.",
    "dresses.empty": "مفيش فساتين بالمواصفات دي في التاريخ ده. جربي مقاس أو نوع تاني، أو كلمينا ونشوفلك.",
    "how.kicker": "سهلة خالص",
    "how.title": "إزاي تحجزي",
    "how.1.title": "اختاري الفستان",
    "how.1.text": "حطي تاريخ مناسبتك وشوفي الفساتين المتاحة فيه بس، من غير ما تضيعي وقتك.",
    "how.2.title": "تعالي جربيه",
    "how.2.text": "ابعتيلنا كود الفستان على الواتساب ونحددلك ميعاد بروفة في المحل.",
    "how.3.title": "احجزيه بعربون",
    "how.3.text": "الفستان يتقفل باسمك في تاريخك، ومحدش غيرك يقدر يحجزه.",
    "reviews.kicker": "من عرايسنا",
    "reviews.title": "قالوا إيه",
    "visit.title": "زورينا في المحل",
    "visit.address": "العنوان",
    "visit.hours": "المواعيد",
    "visit.whatsapp": "واتساب",
    "footer.rights": "كل الحقوق محفوظة"
  },
  "devices": {
    "desktop": {
      "texts": {},
      "sections": {},
      "style": { "heroTitle": 86, "heroText": 19, "heroArt": true, "cardsPerRow": 4 }
    },
    "mobile": {
      "texts": {
        "hero.text": "فساتين زفاف وسواريه وخطوبة. اختاري تاريخ مناسبتك وشوفي المتاح فيه."
      },
      "sections": {},
      "style": { "heroTitle": 44, "heroText": 17, "heroArt": true, "cardsPerRow": 2, "bottomBar": true, "tiktokBar": true }
    }
  },
  "reviews": []
}
;
export const SAMPLE = {
  "note": "المصدر الحقيقي للبيانات دي هو البرنامج. الحجوزات هنا تواريخ بس، من غير أي بيانات عملاء.",
  "dresses": [
    { "code": "W-014", "name": "زفاف أميرة", "type": "زفاف", "sizes": ["S", "M", "L"], "color": "أوف وايت", "visible": true, "forSale": false, "price": null, "booked": [["2026-12-27", "2026-12-29"]], "photos": [], "art": { "shape": "ball", "tint": "#F6DDE3", "line": "#C2416B" } },
    { "code": "W-022", "name": "زفاف ملكي", "type": "زفاف", "sizes": ["S", "M"], "color": "أوف وايت", "visible": true, "forSale": true, "price": null, "booked": [["2026-12-19", "2026-12-23"], ["2027-01-14", "2027-01-17"]], "photos": [], "art": { "shape": "royal", "tint": "#FFF0D6", "line": "#B07A12" } },
    { "code": "W-009", "name": "برنسيس دانتيل", "type": "زفاف", "sizes": ["M"], "color": "أبيض", "visible": true, "forSale": false, "price": null, "booked": [["2026-12-16", "2026-12-20"], ["2026-12-23", "2026-12-25"]], "photos": [], "art": { "shape": "ball", "tint": "#EEF8F2", "line": "#1E6B45" } },
    { "code": "E-031", "name": "سواريه ساتان", "type": "سواريه", "sizes": ["M"], "color": "موف", "visible": true, "forSale": false, "price": null, "booked": [["2027-01-08", "2027-01-10"]], "photos": [], "art": { "shape": "a", "tint": "#E6E1F8", "line": "#4B3D99" } },
    { "code": "E-018", "name": "سواريه ترتر", "type": "سواريه", "sizes": ["L", "XL"], "color": "دهبي", "visible": true, "forSale": true, "price": null, "booked": [], "photos": [], "art": { "shape": "mermaid", "tint": "#FDE7C4", "line": "#8A5A0B" } },
    { "code": "S-007", "name": "خطوبة شيفون", "type": "خطوبة", "sizes": ["L", "XL"], "color": "بينك", "visible": true, "forSale": false, "price": null, "booked": [["2027-01-02", "2027-01-04"]], "photos": [], "art": { "shape": "a", "tint": "#FDEEF2", "line": "#9C2850" } },
    { "code": "S-014", "name": "خطوبة كريستال", "type": "خطوبة", "sizes": ["S", "M"], "color": "سماوي", "visible": true, "forSale": false, "price": null, "booked": [], "photos": [], "art": { "shape": "column", "tint": "#EAF3FB", "line": "#1D5788" } },
    { "code": "E-040", "name": "سواريه مخمل", "type": "سواريه", "sizes": ["M", "L"], "color": "نبيتي", "visible": true, "forSale": false, "price": null, "booked": [["2026-12-30", "2027-01-01"]], "photos": [], "art": { "shape": "mermaid", "tint": "#F6DDE3", "line": "#7A2E5C" } }
  ]
}
;
