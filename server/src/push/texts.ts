/** Les textes courts des notifications et des aperçus de lien, dans les langues de l'interface (le serveur n'importe rien du web). */
import type { Locale } from "../api.ts";

export interface Texts {
  taste: string; wishlist: string; follow: string; news: string; discounts: string; topRated: string; ending: string;
  /** Mention ajoutée à la notification de test. */
  test: string;
  /** Aperçu de lien : promotion terminée. */
  ended: string;
  /** Aperçu de lien : « {final} au lieu de {original} ». */
  insteadOf: string;
  /** Aperçu de lien : « jusqu'au {date} (heure de Paris) ». */
  until: string;
  /** Séparateur entre un titre et son contenu (« : » en français, « ： » en chinois…). */
  colon?: string;
}

const fr: Texts = {
  taste: "Pour vous", wishlist: "Liste de souhaits", follow: "Suivis", news: "Nouveautés", discounts: "Grosses remises",
  topRated: "Mieux notés", ending: "Derniers jours", test: "Exemple fictif : ceci est une notification de test.",
  ended: "Promotion terminée", insteadOf: "{final} au lieu de {original}", until: "jusqu'au {date} (heure de Paris)", colon: " : ",
};
const en: Texts = {
  taste: "For you", wishlist: "Wishlist", follow: "Followed", news: "New", discounts: "Big discounts",
  topRated: "Top rated", ending: "Last days", test: "Fake example: this is a test notification.",
  ended: "Sale ended", insteadOf: "{final} instead of {original}", until: "until {date} (Paris time)",
};
const es: Texts = {
  taste: "Para ti", wishlist: "Lista de deseados", follow: "Seguidos", news: "Novedades", discounts: "Grandes descuentos",
  topRated: "Mejor valorados", ending: "Últimos días", test: "Ejemplo ficticio: esto es una notificación de prueba.",
  ended: "Oferta terminada", insteadOf: "{final} en lugar de {original}", until: "hasta el {date} (hora de París)",
};
const ptBR: Texts = {
  taste: "Para você", wishlist: "Lista de desejos", follow: "Seguidos", news: "Novidades", discounts: "Grandes descontos",
  topRated: "Mais bem avaliados", ending: "Últimos dias", test: "Exemplo fictício: esta é uma notificação de teste.",
  ended: "Promoção encerrada", insteadOf: "{final} em vez de {original}", until: "até {date} (horário de Paris)",
};

export const TEXTS: Record<Locale, Texts> = {
  fr, en, es, "es-419": es, "pt-BR": ptBR, pt: ptBR,
  de: {
    taste: "Für dich", wishlist: "Wunschliste", follow: "Gefolgt", news: "Neu", discounts: "Große Rabatte",
    topRated: "Bestbewertet", ending: "Letzte Tage", test: "Fiktives Beispiel: Dies ist eine Testbenachrichtigung.",
    ended: "Angebot beendet", insteadOf: "{final} statt {original}", until: "bis {date} (Pariser Zeit)",
  },
  it: {
    taste: "Per te", wishlist: "Lista dei desideri", follow: "Seguiti", news: "Novità", discounts: "Grandi sconti",
    topRated: "Più apprezzati", ending: "Ultimi giorni", test: "Esempio fittizio: questa è una notifica di prova.",
    ended: "Offerta terminata", insteadOf: "{final} invece di {original}", until: "fino al {date} (ora di Parigi)",
  },
  nl: {
    taste: "Voor jou", wishlist: "Verlanglijst", follow: "Gevolgd", news: "Nieuw", discounts: "Grote kortingen",
    topRated: "Best beoordeeld", ending: "Laatste dagen", test: "Fictief voorbeeld: dit is een testmelding.",
    ended: "Aanbieding afgelopen", insteadOf: "{final} in plaats van {original}", until: "tot {date} (Parijse tijd)",
  },
  pl: {
    taste: "Dla ciebie", wishlist: "Lista życzeń", follow: "Obserwowane", news: "Nowości", discounts: "Duże zniżki",
    topRated: "Najlepiej oceniane", ending: "Ostatnie dni", test: "Fikcyjny przykład: to jest powiadomienie testowe.",
    ended: "Promocja zakończona", insteadOf: "{final} zamiast {original}", until: "do {date} (czas paryski)",
  },
  ru: {
    taste: "Для вас", wishlist: "Список желаемого", follow: "Отслеживаемые", news: "Новинки", discounts: "Большие скидки",
    topRated: "С лучшими оценками", ending: "Последние дни", test: "Вымышленный пример: это тестовое уведомление.",
    ended: "Акция завершена", insteadOf: "{final} вместо {original}", until: "до {date} (по парижскому времени)",
  },
  uk: {
    taste: "Для вас", wishlist: "Список бажаного", follow: "Відстежувані", news: "Новинки", discounts: "Великі знижки",
    topRated: "З найвищими оцінками", ending: "Останні дні", test: "Вигаданий приклад: це тестове сповіщення.",
    ended: "Акцію завершено", insteadOf: "{final} замість {original}", until: "до {date} (за паризьким часом)",
  },
  tr: {
    taste: "Sana özel", wishlist: "İstek listesi", follow: "Takip edilenler", news: "Yeni", discounts: "Büyük indirimler",
    topRated: "En yüksek puanlılar", ending: "Son günler", test: "Kurgusal örnek: bu bir test bildirimidir.",
    ended: "İndirim sona erdi", insteadOf: "{original} yerine {final}", until: "{date} tarihine kadar (Paris saati)",
  },
  sv: {
    taste: "För dig", wishlist: "Önskelista", follow: "Följda", news: "Nytt", discounts: "Stora rabatter",
    topRated: "Bäst betyg", ending: "Sista dagarna", test: "Fiktivt exempel: detta är en testavisering.",
    ended: "Erbjudandet har avslutats", insteadOf: "{final} i stället för {original}", until: "till {date} (Paristid)",
  },
  da: {
    taste: "Til dig", wishlist: "Ønskeliste", follow: "Fulgte", news: "Nyt", discounts: "Store rabatter",
    topRated: "Bedst bedømt", ending: "Sidste dage", test: "Fiktivt eksempel: dette er en testnotifikation.",
    ended: "Tilbuddet er slut", insteadOf: "{final} i stedet for {original}", until: "til {date} (Paris-tid)",
  },
  no: {
    taste: "For deg", wishlist: "Ønskeliste", follow: "Fulgte", news: "Nytt", discounts: "Store rabatter",
    topRated: "Best vurdert", ending: "Siste dager", test: "Fiktivt eksempel: dette er et testvarsel.",
    ended: "Tilbudet er slutt", insteadOf: "{final} i stedet for {original}", until: "til {date} (Paris-tid)",
  },
  fi: {
    taste: "Sinulle", wishlist: "Toivelista", follow: "Seuratut", news: "Uutta", discounts: "Isot alennukset",
    topRated: "Parhaiten arvioidut", ending: "Viimeiset päivät", test: "Kuvitteellinen esimerkki: tämä on testi-ilmoitus.",
    ended: "Tarjous päättyi", insteadOf: "{final} hinnan {original} sijaan", until: "{date} asti (Pariisin aikaa)",
  },
  cs: {
    taste: "Pro vás", wishlist: "Seznam přání", follow: "Sledované", news: "Novinky", discounts: "Velké slevy",
    topRated: "Nejlépe hodnocené", ending: "Poslední dny", test: "Smyšlený příklad: toto je zkušební oznámení.",
    ended: "Sleva skončila", insteadOf: "{final} místo {original}", until: "do {date} (pařížský čas)",
  },
  hu: {
    taste: "Neked", wishlist: "Kívánságlista", follow: "Követettek", news: "Újdonságok", discounts: "Nagy kedvezmények",
    topRated: "Legjobbra értékelt", ending: "Utolsó napok", test: "Kitalált példa: ez egy tesztértesítés.",
    ended: "Az akció véget ért", insteadOf: "{final} a(z) {original} helyett", until: "eddig: {date} (párizsi idő)",
  },
  ro: {
    taste: "Pentru tine", wishlist: "Lista de dorințe", follow: "Urmărite", news: "Noutăți", discounts: "Reduceri mari",
    topRated: "Cele mai bine evaluate", ending: "Ultimele zile", test: "Exemplu fictiv: aceasta este o notificare de test.",
    ended: "Oferta s-a încheiat", insteadOf: "{final} în loc de {original}", until: "până la {date} (ora Parisului)",
  },
  bg: {
    taste: "За теб", wishlist: "Списък с желания", follow: "Следвани", news: "Ново", discounts: "Големи намаления",
    topRated: "С най-висока оценка", ending: "Последни дни", test: "Измислен пример: това е тестово известие.",
    ended: "Офертата приключи", insteadOf: "{final} вместо {original}", until: "до {date} (парижко време)",
  },
  el: {
    taste: "Για εσάς", wishlist: "Λίστα επιθυμιών", follow: "Παρακολουθούμενα", news: "Νέα", discounts: "Μεγάλες εκπτώσεις",
    topRated: "Κορυφαίες βαθμολογίες", ending: "Τελευταίες μέρες", test: "Φανταστικό παράδειγμα: αυτή είναι δοκιμαστική ειδοποίηση.",
    ended: "Η προσφορά έληξε", insteadOf: "{final} αντί για {original}", until: "έως {date} (ώρα Παρισιού)",
  },
  ja: {
    taste: "あなたへ", wishlist: "ウィッシュリスト", follow: "フォロー中", news: "新着", discounts: "大幅割引",
    topRated: "高評価", ending: "最終日間近", test: "架空の例です：これはテスト通知です。",
    ended: "セールは終了しました", insteadOf: "{original}のところ{final}", until: "{date}まで（パリ時間）", colon: "：",
  },
  ko: {
    taste: "회원님을 위한", wishlist: "위시리스트", follow: "팔로우 중", news: "신규", discounts: "대폭 할인",
    topRated: "높은 평가", ending: "마지막 날", test: "가상의 예시입니다: 테스트 알림입니다.",
    ended: "세일이 종료되었습니다", insteadOf: "{original} → {final}", until: "{date}까지 (파리 시간)",
  },
  "zh-CN": {
    taste: "为你推荐", wishlist: "愿望单", follow: "已关注", news: "新品", discounts: "大幅折扣",
    topRated: "好评", ending: "最后几天", test: "虚构示例：这是一条测试通知。",
    ended: "促销已结束", insteadOf: "{final}（原价 {original}）", until: "截至 {date}（巴黎时间）", colon: "：",
  },
  "zh-TW": {
    taste: "為你推薦", wishlist: "願望清單", follow: "已追蹤", news: "新品", discounts: "大幅折扣",
    topRated: "好評", ending: "最後幾天", test: "虛構範例：這是一則測試通知。",
    ended: "特賣已結束", insteadOf: "{final}（原價 {original}）", until: "至 {date}（巴黎時間）", colon: "：",
  },
  th: {
    taste: "สำหรับคุณ", wishlist: "รายการที่อยากได้", follow: "ที่ติดตาม", news: "ใหม่", discounts: "ลดหนัก",
    topRated: "คะแนนสูงสุด", ending: "วันสุดท้าย", test: "ตัวอย่างสมมติ: นี่คือการแจ้งเตือนทดสอบ",
    ended: "โปรโมชันสิ้นสุดแล้ว", insteadOf: "{final} แทน {original}", until: "ถึง {date} (เวลาปารีส)",
  },
  vi: {
    taste: "Dành cho bạn", wishlist: "Danh sách mong muốn", follow: "Đang theo dõi", news: "Mới", discounts: "Giảm sâu",
    topRated: "Đánh giá cao nhất", ending: "Những ngày cuối", test: "Ví dụ giả định: đây là thông báo thử.",
    ended: "Khuyến mãi đã kết thúc", insteadOf: "{final} thay vì {original}", until: "đến {date} (giờ Paris)",
  },
  id: {
    taste: "Untuk Anda", wishlist: "Wishlist", follow: "Diikuti", news: "Baru", discounts: "Diskon besar",
    topRated: "Ulasan terbaik", ending: "Hari terakhir", test: "Contoh fiktif: ini adalah notifikasi uji.",
    ended: "Promo telah berakhir", insteadOf: "{final} dari {original}", until: "sampai {date} (waktu Paris)",
  },
  ar: {
    taste: "لك", wishlist: "قائمة الأمنيات", follow: "المتابَعة", news: "جديد", discounts: "خصومات كبيرة",
    topRated: "الأعلى تقييمًا", ending: "الأيام الأخيرة", test: "مثال وهمي: هذا إشعار تجريبي.",
    ended: "انتهى العرض", insteadOf: "{final} بدلًا من {original}", until: "حتى {date} (بتوقيت باريس)", colon: ": ",
  },
};

/** « −50 % » en français, « −50% » ailleurs ; les autres langues suivent la mise en forme de leur langue. */
export function percentText(locale: Locale, value: number): string {
  if (locale === "fr") return `${value} %`;
  if (locale === "en") return `${value}%`;
  try {
    return new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0 }).format(value / 100);
  } catch {
    return `${value}%`;
  }
}

export const fill = (template: string, values: Record<string, string>): string =>
  template.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? "");
