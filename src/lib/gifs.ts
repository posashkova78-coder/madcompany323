export interface MemeTemplate {
  id: string;
  name: string;
  lines: number;
  keywords: string[];
  source?: string;
}

export type GifCategoryId =
  | "agamas"
  | "cats"
  | "animals"
  | "reactions"
  | "work"
  | "chats"
  | "movies"
  | "cartoons"
  | "win";

export interface GifItem {
  id: string;
  title: string;
  category: string;
  categoryId: GifCategoryId;
  url: string;
  source?: string;
  searchText: string;
}

export const TARGET_GIF_COUNT = 300;

export const GIF_CATEGORIES: Array<{
  id: "all" | GifCategoryId;
  label: string;
  icon: string;
}> = [
  { id: "all", label: "Все (300)", icon: "✨" },
  { id: "agamas", label: "Агамки", icon: "🦎" },
  { id: "cats", label: "Коты и собаки", icon: "🐱" },
  { id: "animals", label: "Зверята", icon: "🐸" },
  { id: "reactions", label: "Реакции", icon: "😂" },
  { id: "chats", label: "Чаты и споры", icon: "💬" },
  { id: "work", label: "Работа и IT", icon: "💻" },
  { id: "movies", label: "Кино и космос", icon: "🎬" },
  { id: "cartoons", label: "Мульты и игры", icon: "🎮" },
  { id: "win", label: "Успех и жиза", icon: "🏆" },
];

const CATEGORY_TITLES: Record<GifCategoryId, string> = {
  agamas: "Агамки",
  cats: "Коты и собаки",
  animals: "Зверята",
  reactions: "Реакции",
  chats: "Чаты и споры",
  work: "Работа и IT",
  movies: "Кино и космос",
  cartoons: "Мульты и игры",
  win: "Успех и жиза",
};

// 10 curated animated Bearded Dragon (бородатая агама) GIFs hosted locally
export const BEARDED_DRAGON_GIFS: GifItem[] = [
  {
    id: "agama_1",
    title: "Бородатая агама · Приветик!",
    category: "Агамки",
    categoryId: "agamas",
    url: "/gifs/agama-1.gif",
    searchText: "бородатая агама агамка агамки ящерица дракон привет приветик bearded dragon agama",
  },
  {
    id: "agama_2",
    title: "Бородатые агамы · Мы с другом чиллим",
    category: "Агамки",
    categoryId: "agamas",
    url: "/gifs/agama-2.gif",
    searchText: "бородатая агама агамка агамки друг друзья чилл чат ящерица bearded dragon agama",
  },
  {
    id: "agama_3",
    title: "Бородатая агама · Где мои сверчки?!",
    category: "Агамки",
    categoryId: "agamas",
    url: "/gifs/agama-3.gif",
    searchText: "бородатая агама агамка агамки сверчки еда голодный вопрос ящерица bearded dragon agama",
  },
  {
    id: "agama_4",
    title: "Бородатая агама · Сообщение в 3 ночи",
    category: "Агамки",
    categoryId: "agamas",
    url: "/gifs/agama-4.gif",
    searchText: "бородатая агама агамка агамки ночь сообщение шок взгляд ящерица bearded dragon agama",
  },
  {
    id: "agama_5",
    title: "Бородатая агама · Загораю",
    category: "Агамки",
    categoryId: "agamas",
    url: "/gifs/agama-5.gif",
    searchText: "бородатая агама агамка агамки солнце загораю отдых не беспокоить ящерица bearded dragon agama",
  },
  {
    id: "agama_6",
    title: "Бородатая агама · Одобряю этот пост!",
    category: "Агамки",
    categoryId: "agamas",
    url: "/gifs/agama-6.gif",
    searchText: "бородатая агама агамка агамки одобряю лайк улыбка пост ящерица bearded dragon agama",
  },
  {
    id: "agama_7",
    title: "Бородатая агама · Я тут босс",
    category: "Агамки",
    categoryId: "agamas",
    url: "/gifs/agama-7.gif",
    searchText: "бородатая агама агамка агамки босс корона легенда крутой ящерица bearded dragon agama",
  },
  {
    id: "agama_8",
    title: "Бородатая агама · Я ещё сплю...",
    category: "Агамки",
    categoryId: "agamas",
    url: "/gifs/agama-8.gif",
    searchText: "бородатая агама агамка агамки сплю сон понедельник утро ящерица bearded dragon agama",
  },
  {
    id: "agama_9",
    title: "Бородатая агама · Смотрю с любовью",
    category: "Агамки",
    categoryId: "agamas",
    url: "/gifs/agama-9.gif",
    searchText: "бородатая агама агамка агамки любовь сердечки мило ящерица bearded dragon agama",
  },
  {
    id: "agama_10",
    title: "Бородатая агама · Новый мемчик!",
    category: "Агамки",
    categoryId: "agamas",
    url: "/gifs/agama-10.gif",
    searchText: "бородатая агама агамка агамки мем мемчик чат радость ящерица bearded dragon agama",
  },
];

// Explicit 100% accurate semantic assignment for every template in public/data/meme-templates.json
type MemeGifCategoryId = Exclude<GifCategoryId, "agamas">;

const TEMPLATE_CATEGORY_SETS: Record<MemeGifCategoryId, string[]> = {
  // Strictly cats & dogs only
  cats: [
    "bongo",
    "grumpycat",
    "icanhas",
    "persian",
    "woman-cat",
    "boat",
    "doge",
    "cheems",
    "fine",
    "noidea",
    "ntot",
    "mouth",
  ],
  // Strictly other animals & creatures
  animals: [
    "ams",
    "soa",
    "awesome",
    "awesome-awkward",
    "awkward",
    "awkward-awesome",
    "cb",
    "sarcasticbear",
    "biw",
    "iw",
    "ll",
    "snek",
    "seagull",
    "crow",
    "puffin",
    "kermit",
    "sadfrog",
    "fbf",
    "bs",
    "philosoraptor",
    "light",
    "3hd",
    "dragon",
    "cbb",
    "pooh",
  ],
  // Strictly emotions, faces & reactions
  reactions: [
    "agnes",
    "aint-got-time",
    "afraid",
    "crazypills",
    "cryingfloor",
    "dbg",
    "disastergirl",
    "ermg",
    "fa",
    "facepalm",
    "feelsgood",
    "fmr",
    "fwp",
    "harold",
    "headaches",
    "khaby-lame",
    "kombucha",
    "michael-scott",
    "mmm",
    "panik-kalm-panik",
    "regret",
    "rollsafe",
    "scc",
    "sf",
    "sk",
    "slap",
    "sohappy",
    "sohot",
    "stop-it",
    "tenguy",
    "vince",
    "whatyear",
    "wonka",
    "yuno",
    "sad-obama",
    "sad-biden",
    "sad-clinton",
    "sad-bush",
    "sad-boehner",
  ],
  // Strictly office, work, IT, design & IQ memes
  work: [
    "bihw",
    "cake",
    "dwight",
    "gb",
    "ive",
    "jim",
    "midwit",
    "millers",
    "nails",
    "officespace",
    "same",
    "sb",
    "touch",
    "xy",
    "bd",
    "ch",
    "live",
    "made",
    "older",
    "prop3",
    "toohigh",
  ],
  // Strictly dialogues, debates, choices, friendships & chats
  chats: [
    "chair",
    "cmm",
    "db",
    "dg",
    "ds",
    "drowning",
    "exit",
    "friends",
    "handshake",
    "both",
    "ptj",
    "right",
    "spiderman",
    "wallet",
    "wddth",
    "wkh",
    "yodawg",
    "oag",
    "dsm",
    "red",
    "fetch",
    "dodgson",
    "say",
    "pigeon",
    "balloon",
    "bus",
  ],
  // Strictly movies, TV series, sci-fi & space
  movies: [
    "aag",
    "ackbar",
    "astronaut",
    "away",
    "badchoice",
    "because",
    "bilbo",
    "box",
    "captain",
    "captain-america",
    "chosen",
    "elf",
    "gandalf",
    "glasses",
    "grave",
    "hagrid",
    "inigo",
    "joker",
    "jw",
    "keanu",
    "kramer",
    "leo",
    "mini-keanu",
    "mordor",
    "morpheus",
    "perfection",
    "soup-nazi",
    "sparta",
    "stew",
    "winter",
    "jetpack",
  ],
  // Strictly cartoons, animation & gaming
  cartoons: [
    "ants",
    "bad",
    "bender",
    "buzz",
    "cbg",
    "country",
    "elmo",
    "fry",
    "gears",
    "genie",
    "gone",
    "gru",
    "mb",
    "money",
    "noah",
    "patrick",
    "reveal",
    "ski",
    "spongebob",
    "stop",
    "ugandanknuck",
    "waygd",
    "wishes",
    "worst",
    "zero-wing",
  ],
  // Strictly success, wins, lifestyle & everyday humor
  win: [
    "atis",
    "blb",
    "center",
    "crowd",
    "drake",
    "drunk",
    "firsttry",
    "ggg",
    "happening",
    "hipster",
    "home",
    "imsorry",
    "interesting",
    "jd",
    "kk",
    "lrv",
    "mw",
    "nice",
    "oprah",
    "remembers",
    "saltbae",
    "spirit",
    "ss",
    "stonks",
    "success",
    "tried",
    "yallgot",
    "apcr",
    "trump",
    "pool",
  ],
};

const TEMPLATE_TO_CATEGORY = new Map<string, MemeGifCategoryId>();
for (const [cat, ids] of Object.entries(TEMPLATE_CATEGORY_SETS) as Array<
  [MemeGifCategoryId, string[]]
>) {
  for (const id of ids) {
    TEMPLATE_TO_CATEGORY.set(id, cat);
  }
}

interface CaptionPreset {
  top: string;
  bottom: string;
  keywords: string;
}

// Tailored captions specifically matching each category!
const CAPTIONS_BY_CATEGORY: Record<MemeGifCategoryId, CaptionPreset[]> = {
  cats: [
    { top: "Кот: я тихо сплю", bottom: "Кот в 3 часа ночи", keywords: "кот котик ночь спать мяу" },
    { top: "Когда услышал шуршание", bottom: "Я уже на кухне", keywords: "кот собака еда питомец" },
    { top: "Вау какой чат", bottom: "Очень красиво, мяу", keywords: "кот собака доге вау мило" },
    { top: "Утро понедельника", bottom: "Не трогайте, я пушистик", keywords: "кот пёс утро настроение" },
    { top: "Всё под контролем", bottom: "Честно-честно", keywords: "собака кот спокойствие юмор" },
    { top: "Когда погладили", bottom: "И ещё дали вкусняшку", keywords: "питомец кот собака радость" },
  ],
  animals: [
    { top: "Я просто смотрю", bottom: "Но это не моё дело", keywords: "звери животные мем лягушка чай" },
    { top: "Когда всё пошло не так", bottom: "Но ты держишь лицо", keywords: "зверята пингвин тюлень неловко" },
    { top: "Сначала подумал", bottom: "Потом ещё раз подумал", keywords: "динозавр медведь волк мысли" },
    { top: "Тихо сижу в чате", bottom: "И читаю всю драму", keywords: "звери птица чайка змея чат" },
    { top: "Сказал что буду скромным", bottom: "Через 5 минут", keywords: "волк дракон медведь прикол" },
    { top: "Одобряю полностью", bottom: "Ставлю лайк", keywords: "тюлень одобрение звери топ" },
  ],
  reactions: [
    { top: "Когда ответили мгновенно", bottom: "Моя реакция", keywords: "реакция эмоции радость вау" },
    { top: "Прочитал сообщение", bottom: "И завис на минуту", keywords: "шок удивление реакция лицо" },
    { top: "Снаружи: всё отлично", bottom: "Внутри: паника", keywords: "паника улыбка боль смех" },
    { top: "Серьёзно?", bottom: "Да ладно!", keywords: "реакция фейспалм смех ирония" },
    { top: "Когда идея гениальна", bottom: "Почти всегда", keywords: "умный гений реакция мем" },
    { top: "Ну вот, опять", bottom: "А я предупреждал", keywords: "эмоции фейспалм смех жиза" },
  ],
  work: [
    { top: "ИИ обещал за минуту", bottom: "Правлю промпт третий час", keywords: "ии работа код промпт офис" },
    { top: "Это не много", bottom: "Но это честная работа", keywords: "работа офис труд проект" },
    { top: "Прод работает идеально", bottom: "Не дышим и не трогаем", keywords: "it код деплой прод баг" },
    { top: "Созвон на 5 минут", bottom: "Длится уже два часа", keywords: "офис созвон работа митинг" },
    { top: "Когда нашёл баг", bottom: "Который сам написал", keywords: "код баг программист it" },
    { top: "Понедельник 09:00", bottom: "Кофе, спасай", keywords: "работа кофе утро офис" },
  ],
  chats: [
    { top: "Ответить сразу", bottom: "Или подумать 10 минут", keywords: "чат переписка выбор сообщение" },
    { top: "Когда в чате спор", bottom: "А ты просто читаешь", keywords: "спор диалог чат друзья" },
    { top: "Мы с другом в 2 ночи", bottom: "Обсуждаем смысл жизни", keywords: "друзья чат ночь беседа" },
    { top: "Прислали голосовое", bottom: "А у меня Premium", keywords: "чат голосовое мессенджер" },
    { top: "Когда совпали мнения", bottom: "Респект!", keywords: "согласен друзья чат спор" },
    { top: "У нас так не принято", bottom: "Только добрый вайб", keywords: "чат правила общение мем" },
  ],
  movies: [
    { top: "Это ловушка!", bottom: "Будь осторожнее", keywords: "кино фильм космос фантастика" },
    { top: "Всегда так было", bottom: "Ты просто не замечал", keywords: "космос астронавт кино мем" },
    { top: "Когда понял сюжет", bottom: "С первого кадра", keywords: "фильм сериал кино момент" },
    { top: "Нельзя просто так взять", bottom: "И закрыть этот чат", keywords: "кино властелин матрица мем" },
    { top: "Зима близко", bottom: "Готовим чай и мемы", keywords: "сериал кино эпик вайб" },
    { top: "Что если я скажу", bottom: "Что это лучший канал?", keywords: "матрица кино космос шедевр" },
  ],
  cartoons: [
    { top: "Заткнись и возьми", bottom: "Мои реакции!", keywords: "мульт футурама игра мем" },
    { top: "Не уверен, шутка ли это", bottom: "Или ты серьёзно", keywords: "мультфильм фрай сомнение" },
    { top: "Когда остался 1 HP", bottom: "И всё равно затащил", keywords: "игра геймер катка победа" },
    { top: "Идеальный план", bottom: "До последнего пункта", keywords: "мульт план грю спанчбоб" },
    { top: "Мемы повсюду", bottom: "Куда ни глянь", keywords: "мульты игры веселье прикол" },
    { top: "Команда: играем тихо", bottom: "Я через 2 секунды", keywords: "игры команда геймер мем" },
  ],
  win: [
    { top: "Нажал «Участвовать»", bottom: "И реально выиграл!", keywords: "победа успех розыгрыш приз" },
    { top: "С первой попытки!", bottom: "Я сам в шоке", keywords: "успех удача победа топ" },
    { top: "Обычный мессенджер", bottom: "MC: MadCompany", keywords: "топ успех стиль жиза" },
    { top: "Когда всё идёт в гору", bottom: "Чистый стонкс", keywords: "стонкс успех деньги рост" },
    { top: "Когда пришли выходные", bottom: "Ура, отдыхаем!", keywords: "праздник радость жиза успех" },
    { top: "Мои планы на день", bottom: "Сделал всё и даже больше", keywords: "жиза мотивация успех день" },
  ],
};

// Iconic templates get exact, spot-on primary captions
const CUSTOM_PRIMARY_CAPTIONS: Record<string, CaptionPreset> = {
  bongo: { top: "Когда включил трек", bottom: "Тык-тык-тык лапками", keywords: "кот бонго музыка лапки" },
  grumpycat: { top: "Сказали улыбнуться", bottom: "Нет.", keywords: "кот угрюмый нет мем" },
  icanhas: { top: "Можно мне", bottom: "Ещё один мемчик?", keywords: "кот мило чизбургер" },
  persian: { top: "Когда разбудили", bottom: "На 5 минут раньше", keywords: "кот персидский утро" },
  "woman-cat": { top: "Ты опять в чате до ночи!", bottom: "Я просто смотрю мемы", keywords: "кот салат спор женщина" },
  boat: { top: "Пора бы мне", bottom: "Купить лодку", keywords: "кот лодка газета мысли" },
  doge: { top: "Вау, такой стиль", bottom: "Очень Liquid Glass", keywords: "доге собака вау шиба" },
  cheems: { top: "Я сегодня", bottom: "Немного чимс", keywords: "чимс собака мило мем" },
  fine: { top: "Всё вокруг горит", bottom: "Всё в порядке", keywords: "собака огонь кофе норма" },
  noidea: { top: "Когда открыл код", bottom: "Понятия не имею что делаю", keywords: "собака химия не знаю" },
  ntot: { top: "Поиграй со мной", bottom: "Но мяч не забирай!", keywords: "собака мяч игра" },
  mouth: { top: "Хватит гавкать", bottom: "Сейчас 3 часа ночи", keywords: "собака тихо ночь" },
  drake: { top: "Скучные чаты", bottom: "MC: MadCompany", keywords: "дрейк выбор топ" },
  stonks: { top: "Купил Premium", bottom: "Стонкс!", keywords: "стонкс рост успех" },
  success: { top: "Попал в победители", bottom: "Ессс!", keywords: "успех победа малыш" },
  spiderman: { top: "Кто отправил стикер?", bottom: "Ты! Нет, ты!", keywords: "человек паук спор чат" },
  astronaut: { top: "Это лучший чат?", bottom: "Всегда им был", keywords: "космос астронавт всегда" },
  fry: { top: "Не уверен, сарказм ли это", bottom: "Или комплимент", keywords: "фрай футурама сомнение" },
  money: { top: "Увидел неоновые стикеры", bottom: "Забирайте мои деньги!", keywords: "деньги фрай футурама" },
  harold: { top: "Когда всё хорошо", bottom: "Но не совсем", keywords: "гарольд улыбка боль" },
  kermit: { top: "Я промолчу", bottom: "Но это не моё дело", keywords: "кермит лягушка чай" },
  facepalm: { top: "Когда прочитал это", bottom: "Ну как так-то...", keywords: "фейспалм пикард рука лицо" },
  rollsafe: { top: "Не будет проблем", bottom: "Если думать головой", keywords: "умный гений мем" },
  "khaby-lame": { top: "Зачем усложнять?", bottom: "Вот так же проще", keywords: "хаби просто реакция" },
  crowd: { top: "Когда вышло обновление", bottom: "Весь чат ликует!", keywords: "праздник победа толпа ура" },
  spongebob: { top: "«Я лягу спать пораньше»", bottom: "«Я лЯгУ сПаТь ПоРаНьШе»", keywords: "спанчбоб мульт сарказм" },
  gb: { top: "Обычный текст", bottom: "Цветной текст Premium", keywords: "мозг галактика гений" },
  pooh: { top: "Просто смайлик", bottom: "Анимированный стикер", keywords: "винни пух смокинг зверь" },
  seagull: { top: "Вдохнул поглубже...", bottom: "ПРИВЕЕЕЕТ!", keywords: "чайка крик привет птица" },
};

function classifyTemplate(tpl: MemeTemplate): MemeGifCategoryId {
  const mapped = TEMPLATE_TO_CATEGORY.get(tpl.id);
  if (mapped) return mapped;

  const text = `${tpl.id} ${tpl.name} ${(tpl.keywords ?? []).join(" ")}`.toLowerCase();
  if (/\b(cat|kitten|dog|doge|puppy|cheems|cheezburger)\b/.test(text)) return "cats";
  if (/\b(bear|wolf|penguin|frog|seal|snake|shark|lizard|bird|seagull|crow|dragon|raptor|lion|bunny)\b/.test(text)) {
    return "animals";
  }
  if (/\b(office|work|code|brain|iq|paid|redesign)\b/.test(text)) return "work";
  if (/\b(simpsons|futurama|spongebob|south park|family guy|toy story|scooby|aladdin|game|knuckles)\b/.test(text)) {
    return "cartoons";
  }
  if (/\b(star wars|star trek|matrix|harry potter|lord of the rings|jurassic|spider|batman|marvel|space|alien|astronaut)\b/.test(text)) {
    return "movies";
  }
  if (/\b(argument|friend|boyfriend|girlfriend|handshake|mind|buttons)\b/.test(text)) return "chats";
  if (/\b(success|win|stonks|celebration|happy|party)\b/.test(text)) return "win";
  return "reactions";
}

function encodeMemeLine(text: string): string {
  return encodeURIComponent(text.trim().replace(/\s+/g, "_"));
}

/**
 * Builds a deterministic, accurately categorized catalog of exactly 300 unique GIFs.
 * Every template always stays in its true semantic category across variants.
 */
export function buildGifCatalog300(templates: MemeTemplate[]): GifItem[] {
  const valid: Array<{ tpl: MemeTemplate; cat: MemeGifCategoryId }> = [];
  const seenTpl = new Set<string>();

  for (const tpl of templates) {
    if (!tpl?.id || !/^[a-z0-9-]+$/i.test(tpl.id) || tpl.lines < 1 || seenTpl.has(tpl.id)) {
      continue;
    }
    seenTpl.add(tpl.id);
    valid.push({ tpl, cat: classifyTemplate(tpl) });
  }

  // Start with the 10 bearded dragon GIFs (replacing 10 duplicate pass-2/3 slots to stay at exact 300)
  const out: GifItem[] = [...BEARDED_DRAGON_GIFS];
  const seenUrls = new Set<string>(BEARDED_DRAGON_GIFS.map((g) => g.url));
  const catCounter: Record<MemeGifCategoryId, number> = {
    cats: 0,
    animals: 0,
    reactions: 0,
    work: 0,
    chats: 0,
    movies: 0,
    cartoons: 0,
    win: 0,
  };

  // Pass 1: every unique template in its exact category with a matching caption (209 items)
  for (const { tpl, cat } of valid) {
    if (out.length >= TARGET_GIF_COUNT) break;
    const pool = CAPTIONS_BY_CATEGORY[cat];
    const preset = CUSTOM_PRIMARY_CAPTIONS[tpl.id] ?? pool[catCounter[cat] % pool.length];
    catCounter[cat] += 1;
    const lines = tpl.lines >= 2 ? [preset.top, preset.bottom] : [preset.top];
    const url = `https://api.memegen.link/images/${tpl.id}/${lines
      .map(encodeMemeLine)
      .join("/")}.gif`;
    if (seenUrls.has(url)) continue;
    seenUrls.add(url);
    const displayName = tpl.name?.trim() || tpl.id.toUpperCase();
    out.push({
      id: `${tpl.id}_v1`,
      title: `${displayName} · ${preset.top}`,
      category: CATEGORY_TITLES[cat],
      categoryId: cat,
      url,
      source: tpl.source,
      searchText: `${displayName} ${tpl.id} ${(tpl.keywords ?? []).join(" ")} ${CATEGORY_TITLES[cat]} ${preset.top} ${preset.bottom} ${preset.keywords}`.toLowerCase(),
    });
  }

  // Pass 2: balanced second editions prioritizing favorite categories (especially cats, animals, chats, cartoons)
  const priorityOrder: MemeGifCategoryId[] = [
    "cats",
    "animals",
    "chats",
    "work",
    "cartoons",
    "movies",
    "win",
    "reactions",
  ];

  // Give cats a 2nd and 3rd caption so the "Коты и собаки" tab feels rich & strictly on-topic
  for (const pass of [2, 3]) {
    for (const cat of priorityOrder) {
      if (out.length >= TARGET_GIF_COUNT) break;
      const group = valid.filter((v) => v.cat === cat);
      const maxForCat = pass === 2 ? (cat === "cats" ? group.length : 12) : cat === "cats" ? 6 : 0;
      const pool = CAPTIONS_BY_CATEGORY[cat];
      let added = 0;
      for (const { tpl } of group) {
        if (out.length >= TARGET_GIF_COUNT || added >= maxForCat) break;
        const preset = pool[(catCounter[cat] + pass) % pool.length];
        catCounter[cat] += 1;
        const lines = tpl.lines >= 2 ? [preset.top, preset.bottom] : [preset.top];
        const url = `https://api.memegen.link/images/${tpl.id}/${lines
          .map(encodeMemeLine)
          .join("/")}.gif`;
        if (seenUrls.has(url)) continue;
        seenUrls.add(url);
        const displayName = tpl.name?.trim() || tpl.id.toUpperCase();
        out.push({
          id: `${tpl.id}_v${pass}`,
          title: `${displayName} · ${preset.top}`,
          category: CATEGORY_TITLES[cat],
          categoryId: cat,
          url,
          source: tpl.source,
          searchText: `${displayName} ${tpl.id} ${(tpl.keywords ?? []).join(" ")} ${CATEGORY_TITLES[cat]} ${preset.top} ${preset.bottom} ${preset.keywords}`.toLowerCase(),
        });
        added++;
      }
    }
  }

  // Fill any remaining slots up to exact 300 while keeping every template in its exact category
  for (const { tpl, cat } of valid) {
    if (out.length >= TARGET_GIF_COUNT) break;
    const pool = CAPTIONS_BY_CATEGORY[cat];
    for (let k = 0; k < pool.length && out.length < TARGET_GIF_COUNT; k++) {
      const preset = pool[(catCounter[cat] + k + 1) % pool.length];
      const lines = tpl.lines >= 2 ? [preset.top, preset.bottom] : [preset.top];
      const url = `https://api.memegen.link/images/${tpl.id}/${lines
        .map(encodeMemeLine)
        .join("/")}.gif`;
      if (seenUrls.has(url)) continue;
      seenUrls.add(url);
      catCounter[cat] += 1;
      const displayName = tpl.name?.trim() || tpl.id.toUpperCase();
      out.push({
        id: `${tpl.id}_x${k}`,
        title: `${displayName} · ${preset.top}`,
        category: CATEGORY_TITLES[cat],
        categoryId: cat,
        url,
        source: tpl.source,
        searchText: `${displayName} ${tpl.id} ${(tpl.keywords ?? []).join(" ")} ${CATEGORY_TITLES[cat]} ${preset.top} ${preset.bottom} ${preset.keywords}`.toLowerCase(),
      });
      break;
    }
  }

  return out;
}

let memoryGifCatalog: GifItem[] | null = null;
let memoryGifPromise: Promise<GifItem[]> | null = null;

export async function loadCachedGifCatalog(): Promise<GifItem[]> {
  if (memoryGifCatalog && memoryGifCatalog.length > 0) return memoryGifCatalog;
  if (memoryGifPromise) return memoryGifPromise;

  memoryGifPromise = fetch("/data/meme-templates.json", { cache: "force-cache" })
    .then((r) => {
      if (!r.ok) throw new Error("Не удалось загрузить GIF-каталог");
      return r.json();
    })
    .then((d) => {
      const list = Array.isArray(d?.templates) ? buildGifCatalog300(d.templates) : [];
      memoryGifCatalog = list;
      return list;
    })
    .catch((err) => {
      memoryGifPromise = null;
      throw err;
    });

  return memoryGifPromise;
}
