/**
 * Données fictives par langue (étiquettes, noms de jeux) pour que le serveur de test se comporte comme la production
 * dans les 30 langues d'interface. Le français et l'anglais viennent de `data.ts` ; `es-419` suit `es` et `pt` suit `pt-BR`.
 * Les noms de jeux sont « adjectif + nom » inventés, sans accord de genre (ce sont des données de démonstration).
 */
import type { Locale } from "../locales.ts";

interface LangueDemo {
  /** Dans l'ordre de `DEMO_TAGS`. */
  tags: string;
  /** Dans l'ordre des adjectifs de `data.ts`. */
  adj: string;
  /** Dans l'ordre des noms de `data.ts`. */
  nom: string;
  /** Le nom vient avant l'adjectif (« Royaume Oublié »). */
  apres?: boolean;
  /** Sans espace entre les deux mots (chinois, japonais). */
  collé?: boolean;
}

const LANGUES: Partial<Record<Locale, LangueDemo>> = {
  de: {
    tags: "Action|Abenteuer|Rollenspiel|Simulation|Strategie|Gelegenheitsspiel|Indie|Überleben|Horror|Einzelspieler|Mehrspieler|Storyreich|Sexuelle Inhalte|Nacktheit|NSFW|Hentai|Idle",
    adj: "Vergessenes|Fernes|Verlorenes|Wildes|Phantom|Kristall|Uhrwerk|Nächtliches|Ewiges|Zerbrochenes",
    nom: "Königreich|Reise|Verlies|Labyrinth|Imperium|Obstgarten|Leuchtturm|Turnier|Werft|Archipel|Pfad|Werkstatt",
  },
  es: {
    tags: "Acción|Aventura|RPG|Simulación|Estrategia|Casual|Indie|Supervivencia|Terror|Un jugador|Multijugador|Rico en historia|Contenido sexual|Desnudez|NSFW|Hentai|Incremental",
    adj: "Olvidado|Lejano|Perdido|Salvaje|Fantasma|Cristalino|Mecánico|Nocturno|Eterno|Roto",
    nom: "Reino|Viaje|Mazmorra|Laberinto|Imperio|Huerto|Faro|Torneo|Astillero|Archipiélago|Sendero|Taller",
    apres: true,
  },
  "pt-BR": {
    tags: "Ação|Aventura|RPG|Simulação|Estratégia|Casual|Indie|Sobrevivência|Terror|Um jogador|Multijogador|Rico em história|Conteúdo sexual|Nudez|NSFW|Hentai|Incremental",
    adj: "Esquecido|Distante|Perdido|Selvagem|Fantasma|Cristalino|Mecânico|Noturno|Eterno|Quebrado",
    nom: "Reino|Jornada|Masmorra|Labirinto|Império|Pomar|Farol|Torneio|Estaleiro|Arquipélago|Trilha|Oficina",
    apres: true,
  },
  it: {
    tags: "Azione|Avventura|GdR|Simulazione|Strategia|Casual|Indie|Sopravvivenza|Horror|Giocatore singolo|Multigiocatore|Ricco di storia|Contenuti sessuali|Nudità|NSFW|Hentai|Incrementale",
    adj: "Dimenticato|Lontano|Perduto|Selvaggio|Fantasma|Cristallino|Meccanico|Notturno|Eterno|Spezzato",
    nom: "Regno|Viaggio|Sotterraneo|Labirinto|Impero|Frutteto|Faro|Torneo|Cantiere|Arcipelago|Sentiero|Officina",
    apres: true,
  },
  nl: {
    tags: "Actie|Avontuur|Rollenspel|Simulatie|Strategie|Casual|Indie|Overleven|Horror|Singleplayer|Multiplayer|Verhaalrijk|Seksuele inhoud|Naaktheid|NSFW|Hentai|Incrementeel",
    adj: "Vergeten|Verre|Verloren|Wilde|Spook|Kristallen|Uurwerk|Nachtelijke|Eeuwige|Gebroken",
    nom: "Koninkrijk|Reis|Kerker|Labyrint|Rijk|Boomgaard|Vuurtoren|Toernooi|Scheepswerf|Archipel|Pad|Werkplaats",
  },
  pl: {
    tags: "Akcja|Przygodowe|RPG|Symulacje|Strategia|Casual|Indie|Survival|Horror|Jeden gracz|Wielu graczy|Fabularne|Treści seksualne|Nagość|NSFW|Hentai|Klikacze",
    adj: "Zapomniane|Dalekie|Zagubione|Dzikie|Widmowe|Kryształowe|Mechaniczne|Nocne|Wieczne|Złamane",
    nom: "Królestwo|Podróż|Loch|Labirynt|Imperium|Sad|Latarnia|Turniej|Stocznia|Archipelag|Szlak|Warsztat",
  },
  ru: {
    tags: "Экшен|Приключения|Ролевые игры|Симуляторы|Стратегии|Казуальные игры|Инди|Выживание|Ужасы|Для одного игрока|Мультиплеер|С глубоким сюжетом|Сексуальный контент|Обнажёнка|NSFW|Хентай|Кликеры",
    adj: "Забытое|Далёкое|Потерянное|Дикое|Призрачное|Хрустальное|Заводное|Ночное|Вечное|Разбитое",
    nom: "Королевство|Путешествие|Подземелье|Лабиринт|Империя|Сад|Маяк|Турнир|Верфь|Архипелаг|Тропа|Мастерская",
  },
  uk: {
    tags: "Екшн|Пригоди|Рольові ігри|Симулятори|Стратегії|Казуальні ігри|Інді|Виживання|Жахи|Для одного гравця|Мультиплеєр|З глибоким сюжетом|Сексуальний контент|Оголеність|NSFW|Хентай|Клікери",
    adj: "Забуте|Далеке|Втрачене|Дике|Примарне|Кришталеве|Заводне|Нічне|Вічне|Зламане",
    nom: "Королівство|Подорож|Підземелля|Лабіринт|Імперія|Сад|Маяк|Турнір|Верф|Архіпелаг|Стежка|Майстерня",
  },
  tr: {
    tags: "Aksiyon|Macera|RPG|Simülasyon|Strateji|Basit|Bağımsız|Hayatta Kalma|Korku|Tek Oyunculu|Çok Oyunculu|Hikaye Odaklı|Cinsel İçerik|Çıplaklık|NSFW|Hentai|Artımlı",
    adj: "Unutulmuş|Uzak|Kayıp|Vahşi|Hayalet|Kristal|Mekanik|Gece|Ebedi|Kırık",
    nom: "Krallık|Yolculuk|Zindan|Labirent|İmparatorluk|Meyve Bahçesi|Deniz Feneri|Turnuva|Tersane|Takımadalar|Patika|Atölye",
  },
  sv: {
    tags: "Action|Äventyr|Rollspel|Simulering|Strategi|Casual|Indie|Överlevnad|Skräck|Enspelarläge|Flerspelarläge|Berättelsedrivet|Sexuellt innehåll|Nakenhet|NSFW|Hentai|Inkrementell",
    adj: "Bortglömda|Avlägsna|Förlorade|Vilda|Spöklika|Kristall|Urverks|Nattliga|Eviga|Trasiga",
    nom: "Kungariket|Resan|Fängelsehålan|Labyrinten|Imperiet|Fruktträdgården|Fyren|Turneringen|Varvet|Arkipelagen|Stigen|Verkstaden",
  },
  da: {
    tags: "Action|Eventyr|Rollespil|Simulation|Strategi|Casual|Indie|Overlevelse|Gys|Enkeltspiller|Multiplayer|Historierig|Seksuelt indhold|Nøgenhed|NSFW|Hentai|Inkrementel",
    adj: "Glemte|Fjerne|Tabte|Vilde|Spøgelses|Krystal|Urværks|Natlige|Evige|Knuste",
    nom: "Kongerige|Rejse|Fangehul|Labyrint|Imperium|Frugthave|Fyrtårn|Turnering|Værft|Øgruppe|Sti|Værksted",
  },
  no: {
    tags: "Action|Eventyr|Rollespill|Simulering|Strategi|Casual|Indie|Overlevelse|Skrekk|Enspiller|Flerspiller|Historierikt|Seksuelt innhold|Nakenhet|NSFW|Hentai|Inkrementell",
    adj: "Glemte|Fjerne|Tapte|Ville|Spøkelses|Krystall|Urverks|Nattlige|Evige|Knuste",
    nom: "Kongerike|Reise|Fangehull|Labyrint|Imperium|Frukthage|Fyrtårn|Turnering|Verft|Øygruppe|Sti|Verksted",
  },
  fi: {
    tags: "Toiminta|Seikkailu|Roolipeli|Simulaatio|Strategia|Rento|Indie|Selviytyminen|Kauhu|Yksinpeli|Moninpeli|Tarinavetoinen|Seksuaalinen sisältö|Alastomuus|NSFW|Hentai|Inkrementaalinen",
    adj: "Unohdettu|Kaukainen|Kadonnut|Villi|Aavemainen|Kristalli|Kellokoneisto|Yöllinen|Ikuinen|Rikkoutunut",
    nom: "Kuningaskunta|Matka|Luola|Labyrintti|Imperiumi|Hedelmätarha|Majakka|Turnaus|Telakka|Saaristo|Polku|Verstas",
  },
  cs: {
    tags: "Akční|Dobrodružné|RPG|Simulátory|Strategie|Nenáročné|Nezávislé|Přežití|Horor|Pro jednoho hráče|Pro více hráčů|Příběhové|Sexuální obsah|Nahota|NSFW|Hentai|Inkrementální",
    adj: "Zapomenuté|Vzdálené|Ztracené|Divoké|Přízračné|Křišťálové|Strojové|Noční|Věčné|Rozbité",
    nom: "Království|Cesta|Kobka|Labyrint|Impérium|Sad|Maják|Turnaj|Loděnice|Souostroví|Stezka|Dílna",
  },
  hu: {
    tags: "Akció|Kaland|Szerepjáték|Szimulátor|Stratégia|Könnyed|Indie|Túlélés|Horror|Egyjátékos|Többjátékos|Sztorigazdag|Szexuális tartalom|Meztelenség|NSFW|Hentai|Inkrementális",
    adj: "Elfeledett|Távoli|Elveszett|Vad|Fantom|Kristály|Óraműves|Éjszakai|Örök|Összetört",
    nom: "Királyság|Utazás|Katakomba|Labirintus|Birodalom|Gyümölcsös|Világítótorony|Torna|Hajógyár|Szigetvilág|Ösvény|Műhely",
  },
  ro: {
    tags: "Acțiune|Aventură|Joc de rol|Simulare|Strategie|Casual|Indie|Supraviețuire|Groază|Un singur jucător|Multiplayer|Bogat în poveste|Conținut sexual|Nuditate|NSFW|Hentai|Incremental",
    adj: "Uitat|Îndepărtat|Pierdut|Sălbatic|Fantomă|Cristalin|Mecanic|Nocturn|Etern|Spart",
    nom: "Regatul|Călătoria|Temnița|Labirintul|Imperiul|Livada|Farul|Turneul|Șantierul|Arhipelagul|Poteca|Atelierul",
    apres: true,
  },
  bg: {
    tags: "Екшън|Приключенски|Ролеви игри|Симулации|Стратегии|Казуални|Инди|Оцеляване|Ужаси|За един играч|Мултиплейър|С богата история|Сексуално съдържание|Голота|NSFW|Хентай|Инкрементални",
    adj: "Забравеното|Далечното|Изгубеното|Дивото|Призрачното|Кристалното|Механичното|Нощното|Вечното|Счупеното",
    nom: "Кралство|Пътуване|Подземие|Лабиринт|Империя|Овощна градина|Фар|Турнир|Корабостроителница|Архипелаг|Пътека|Работилница",
  },
  el: {
    tags: "Δράση|Περιπέτεια|RPG|Προσομοίωση|Στρατηγική|Χαλαρό|Indie|Επιβίωση|Τρόμου|Μονός παίκτης|Πολλαπλοί παίκτες|Πλούσια πλοκή|Σεξουαλικό περιεχόμενο|Γυμνότητα|NSFW|Hentai|Αυξητικό",
    adj: "Ξεχασμένο|Μακρινό|Χαμένο|Άγριο|Φάντασμα|Κρυστάλλινο|Μηχανικό|Νυχτερινό|Αιώνιο|Σπασμένο",
    nom: "Βασίλειο|Ταξίδι|Μπουντρούμι|Λαβύρινθος|Αυτοκρατορία|Περιβόλι|Φάρος|Τουρνουά|Ναυπηγείο|Αρχιπέλαγος|Μονοπάτι|Εργαστήριο",
  },
  ja: {
    tags: "アクション|アドベンチャー|RPG|シミュレーション|ストラテジー|カジュアル|インディー|サバイバル|ホラー|シングルプレイヤー|マルチプレイヤー|ストーリー重視|性的コンテンツ|ヌード|NSFW|Hentai|放置系",
    adj: "忘れられた|遠い|失われた|野生の|幻の|水晶の|機巧の|夜の|永遠の|砕けた",
    nom: "王国|旅|地下牢|迷宮|帝国|果樹園|灯台|大会|造船所|群島|小道|工房",
    collé: true,
  },
  ko: {
    tags: "액션|어드벤처|RPG|시뮬레이션|전략|캐주얼|인디|생존|공포|싱글 플레이어|멀티플레이어|스토리 중심|성적인 콘텐츠|노출|NSFW|Hentai|방치형",
    adj: "잊힌|먼|잃어버린|야생의|유령|수정|태엽|밤의|영원한|부서진",
    nom: "왕국|여정|던전|미로|제국|과수원|등대|토너먼트|조선소|군도|오솔길|공방",
  },
  "zh-CN": {
    tags: "动作|冒险|角色扮演|模拟|策略|休闲|独立|生存|恐怖|单人|多人|剧情丰富|性内容|裸露|NSFW|Hentai|增量",
    adj: "被遗忘的|遥远的|失落的|荒野的|幽灵|水晶|发条|夜行|永恒的|破碎的",
    nom: "王国|旅程|地下城|迷宫|帝国|果园|灯塔|锦标赛|船坞|群岛|小径|工坊",
    collé: true,
  },
  "zh-TW": {
    tags: "動作|冒險|角色扮演|模擬|策略|休閒|獨立|生存|恐怖|單人|多人|劇情豐富|性內容|裸露|NSFW|Hentai|增量",
    adj: "被遺忘的|遙遠的|失落的|荒野的|幽靈|水晶|發條|夜行|永恆的|破碎的",
    nom: "王國|旅程|地下城|迷宮|帝國|果園|燈塔|錦標賽|船塢|群島|小徑|工坊",
    collé: true,
  },
  th: {
    tags: "แอ็กชัน|ผจญภัย|สวมบทบาท|จำลอง|วางแผน|เล่นสบาย ๆ|อินดี้|เอาชีวิตรอด|สยองขวัญ|เล่นคนเดียว|ผู้เล่นหลายคน|เนื้อเรื่องเข้มข้น|เนื้อหาทางเพศ|ภาพเปลือย|NSFW|Hentai|สะสมต่อเนื่อง",
    adj: "ที่ถูกลืม|แดนไกล|ที่สูญหาย|ป่าเถื่อน|ผี|คริสตัล|กลไก|ยามราตรี|นิรันดร์|ที่แตกสลาย",
    nom: "อาณาจักร|การเดินทาง|ดันเจียน|เขาวงกต|จักรวรรดิ|สวนผลไม้|ประภาคาร|การแข่งขัน|อู่ต่อเรือ|หมู่เกาะ|เส้นทาง|โรงงาน",
    apres: true,
  },
  vi: {
    tags: "Hành động|Phiêu lưu|Nhập vai|Mô phỏng|Chiến thuật|Giải trí nhẹ nhàng|Độc lập|Sinh tồn|Kinh dị|Một người chơi|Nhiều người chơi|Cốt truyện phong phú|Nội dung tình dục|Khỏa thân|NSFW|Hentai|Tăng dần",
    adj: "Bị lãng quên|Xa xôi|Thất lạc|Hoang dã|Bóng ma|Pha lê|Cơ khí|Đêm|Vĩnh cửu|Vỡ nát",
    nom: "Vương quốc|Hành trình|Hầm ngục|Mê cung|Đế chế|Vườn cây ăn quả|Hải đăng|Giải đấu|Xưởng đóng tàu|Quần đảo|Lối mòn|Xưởng",
    apres: true,
  },
  id: {
    tags: "Aksi|Petualangan|RPG|Simulasi|Strategi|Santai|Indie|Bertahan hidup|Horor|Pemain tunggal|Multipemain|Kaya cerita|Konten seksual|Ketelanjangan|NSFW|Hentai|Inkremental",
    adj: "Terlupakan|Jauh|Hilang|Liar|Hantu|Kristal|Mekanis|Malam|Abadi|Hancur",
    nom: "Kerajaan|Perjalanan|Ruang Bawah Tanah|Labirin|Kekaisaran|Kebun Buah|Mercusuar|Turnamen|Galangan Kapal|Kepulauan|Jalur|Bengkel",
    apres: true,
  },
  ar: {
    tags: "أكشن|مغامرة|لعب أدوار|محاكاة|استراتيجية|ألعاب خفيفة|مستقلة|البقاء|رعب|لاعب واحد|متعدد اللاعبين|غنية بالقصة|محتوى جنسي|عري|NSFW|هنتاي|تدريجية",
    adj: "المنسية|البعيدة|الضائعة|البرية|الشبحية|البلورية|الآلية|الليلية|الأبدية|المحطمة",
    nom: "المملكة|الرحلة|الزنزانة|المتاهة|الإمبراطورية|البستان|المنارة|البطولة|حوض السفن|الأرخبيل|الدرب|الورشة",
    apres: true,
  },
};

/** La langue dont une langue d'interface reprend les textes (variantes régionales de la boutique). */
const SUIT: Partial<Record<Locale, Locale>> = { "es-419": "es", pt: "pt-BR" };

export interface TextesLangue {
  tags: readonly string[];
  adj: readonly string[];
  nom: readonly string[];
  apres: boolean;
  collé: boolean;
}

/** Les textes fictifs d'une langue d'interface ; `undefined` pour le français et l'anglais, qui viennent de `data.ts`. */
export function demoLangue(locale: Locale): TextesLangue | undefined {
  const l = LANGUES[SUIT[locale] ?? locale];
  if (!l) return undefined;
  return { tags: l.tags.split("|"), adj: l.adj.split("|"), nom: l.nom.split("|"), apres: l.apres === true, collé: l.collé === true };
}

/** Le nom fictif d'un jeu (adjectif `a`, nom `n`) dans une langue. */
export function nomDansLangue(t: TextesLangue, a: number, n: number): string {
  const adj = t.adj[a]!;
  const nom = t.nom[n]!;
  const sep = t.collé ? "" : " ";
  return t.apres ? `${nom}${sep}${adj}` : `${adj}${sep}${nom}`;
}
