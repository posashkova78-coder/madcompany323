export type PremiumEmojiCategoryId =
  | "neon"
  | "vip"
  | "emotions"
  | "love"
  | "gestures"
  | "animals"
  | "hype";

export interface PremiumEmojiItem {
  id: string;
  label: string;
  fallback: string;
  src: string;
  glow: string;
  category: PremiumEmojiCategoryId;
  search: string;
}

export const PREMIUM_EMOJI_CATEGORIES: Array<{
  id: PremiumEmojiCategoryId;
  label: string;
  icon: string;
}> = [
  { id: "neon", label: "Неон", icon: "⚡" },
  { id: "vip", label: "VIP", icon: "👑" },
  { id: "emotions", label: "Эмоции", icon: "🤩" },
  { id: "love", label: "Любовь", icon: "❤️" },
  { id: "gestures", label: "Жесты", icon: "👋" },
  { id: "animals", label: "Зверята", icon: "🐱" },
  { id: "hype", label: "Вайб", icon: "🎉" },
];

type RawPe = [string, string, string, string, string, "svg" | "webp"];

const RAW_PE: Record<PremiumEmojiCategoryId, RawPe[]> = {
  // 20 Неоновых анимированных премиум-реакций и эмодзи (заменили 20 обычных!)
  neon: [
    ["neon_heart", "Неон-сердце", "💖", "#FF1E8E", "неон сердце любовь розовый", "webp"],
    ["neon_fire", "Неон-пламя", "🔥", "#B8FF00", "неон огонь пламя лайм кислота", "webp"],
    ["neon_bolt", "Неон-молния", "⚡", "#00F0FF", "неон молния циан энергия", "webp"],
    ["neon_crown", "Неон-корона", "👑", "#FFE600", "неон корона золото вип босс", "webp"],
    ["neon_star", "Неон-звезда", "🌟", "#C8FF00", "неон звезда лайм сияние", "webp"],
    ["neon_diamond", "Неон-алмаз", "💎", "#00E5FF", "неон алмаз кристалл циан", "webp"],
    ["neon_spark", "Неон-искры", "✨", "#C084FC", "неон искры фиолетовый магия", "webp"],
    ["neon_skull", "Неон-череп", "💀", "#00FFA3", "неон череп мята мем", "webp"],
    ["neon_devil", "Неон-демон", "😈", "#B84DFF", "неон демон фиолетовый дерзкий", "webp"],
    ["neon_ghost", "Неон-призрак", "👻", "#00E5FF", "неон призрак буу циан", "webp"],
    ["neon_alien", "Неон-пришелец", "👽", "#ADFF00", "неон пришелец лайм космос", "webp"],
    ["neon_cat", "Неон-кот", "😻", "#FF2E93", "неон кот котик любовь розовый", "webp"],
    ["neon_rocket", "Неон-ракета", "🚀", "#00D8FF", "неон ракета космос циан", "webp"],
    ["neon_ufo", "Неон-НЛО", "🛸", "#00FFA3", "неон нло тарелка мята", "webp"],
    ["neon_music", "Неон-музыка", "🎶", "#FF38B8", "неон музыка ноты трек", "webp"],
    ["neon_like", "Неон-лайк", "👍", "#C8FF00", "неон лайк класс лайм", "webp"],
    ["neon_100", "Неон-сотка", "💯", "#FF2957", "неон сто 100 топ факт", "webp"],
    ["neon_boom", "Неон-взрыв", "💥", "#FF6A00", "неон взрыв бум оранжевый", "webp"],
    ["neon_disco", "Неон-диско", "🪩", "#E040FB", "неон диско шар вечеринка", "webp"],
    ["neon_eye", "Неон-глаза", "👀", "#00F0FF", "неон глаза смотрю циан", "webp"],
  ],
  // 12 VIP & Брендовые
  vip: [
    ["mc", "MC Неон", "⚡", "#C8FF00", "mc madcompany лого бренд неон", "svg"],
    ["vip", "VIP Бейдж", "🌟", "#FACC15", "vip вип премиум золото статус", "svg"],
    ["crown", "Корона", "👑", "#FACC15", "корона король топ босс вип", "webp"],
    ["diamond", "Бриллиант", "💎", "#38BDF8", "алмаз бриллиант кристалл премиум", "webp"],
    ["sparkles", "Сияние", "✨", "#C8FF00", "искры сияние блёстки магия", "webp"],
    ["star", "Звезда", "🌟", "#FACC15", "звезда сияние топ премиум", "webp"],
    ["bolt", "Молния", "⚡", "#C8FF00", "молния энергия скорость неон", "webp"],
    ["fire", "Огонь", "🔥", "#FF6B00", "огонь пламя жара топ пушка", "webp"],
    ["rocket", "Ракета", "🚀", "#00F0FF", "ракета космос взлёт старт", "webp"],
    ["check", "Галочка", "✅", "#22E58B", "галочка ок готово проверено да", "webp"],
    ["trophy", "Кубок", "🏆", "#FACC15", "кубок победа чемпион приз", "webp"],
    ["card", "Деньги летят", "💸", "#22E58B", "деньги оплата донат купюры кэш", "webp"],
  ],
  // 18 Эмоции
  emotions: [
    ["joy", "Смех до слёз", "😂", "#FACC15", "смех ржу хаха слёзы весело", "webp"],
    ["rofl", "Катаюсь от смеха", "🤣", "#FACC15", "рофл лол смех угар", "webp"],
    ["cool", "Крутой", "😎", "#C8FF00", "крутой очки стиль босс", "webp"],
    ["starstruck", "Восторг", "🤩", "#FACC15", "восторг звёзды вау супер", "webp"],
    ["partying", "Вечеринка", "🥳", "#F472B6", "праздник др вечеринка ура", "webp"],
    ["mindblown", "Взрыв мозга", "🤯", "#FF6B00", "взрыв мозга шок вау", "webp"],
    ["melt", "Таю", "🫠", "#FBBF24", "таю жара неловко мем", "webp"],
    ["salute", "Салют", "🫡", "#22E58B", "салют принял респект честь", "webp"],
    ["wink", "Подмигнул", "😉", "#FACC15", "подмигнуть флирт улыбка", "webp"],
    ["blush", "Милая улыбка", "😊", "#FBBF24", "мило улыбка спасибо тепло", "webp"],
    ["angel", "Ангел", "😇", "#38BDF8", "ангел нимб добрый святой", "webp"],
    ["moneyface", "Богатей", "🤑", "#22E58B", "деньги баксы богатый кэш", "webp"],
    ["think", "Задумался", "🤔", "#FBBF24", "думаю вопрос хм мысль", "webp"],
    ["plead", "Умоляю", "🥺", "#60A5FA", "мило пожалуйста глазки прошу", "webp"],
    ["sob", "Плачу", "😭", "#38BDF8", "плачу грусть слёзы боль", "webp"],
    ["scream", "Шок и крик", "😱", "#38BDF8", "шок крик ужас страх", "webp"],
    ["hot", "Жарко", "🥵", "#FF4D5E", "жарко горячо огонь пот", "webp"],
    ["cold", "Замёрз", "🥶", "#00F0FF", "холод лёд фриз круто", "webp"],
  ],
  // 12 Любовь и сердца
  love: [
    ["heart", "Красное сердце", "❤️", "#FF2E93", "сердце любовь лайк красное", "webp"],
    ["heartfire", "Сердце в огне", "❤️‍🔥", "#FF6B00", "сердце огонь страсть любовь", "webp"],
    ["sparkheart", "Сияющее сердце", "💖", "#F472B6", "сердце сияние искры любовь", "webp"],
    ["cupid", "Стрела Купидона", "💘", "#FB7185", "стрела купидон влюбился", "webp"],
    ["greenheart", "Лайм-сердце", "💚", "#C8FF00", "зелёное сердце лайм", "webp"],
    ["purpleheart", "Фиолетовое сердце", "💜", "#A855F7", "фиолетовое сердце неон", "webp"],
    ["blueheart", "Синее сердце", "💙", "#38BDF8", "синее сердце любовь", "webp"],
    ["pinkheart", "Розовое сердце", "🩷", "#F472B6", "розовое сердце нежность", "webp"],
    ["brokenheart", "Разбитое сердце", "💔", "#FF4D5E", "разбито грусть сердце", "webp"],
    ["hearteyes", "Влюблён", "😍", "#FF2E93", "влюблён обожаю красота", "webp"],
    ["smilinghearts", "В сердечках", "🥰", "#F472B6", "милота люблю обожаю", "webp"],
    ["kiss", "Поцелуй", "😘", "#FB7185", "поцелуй чмок любовь", "webp"],
  ],
  // 10 Жесты и персонажи
  gestures: [
    ["wave", "Привет", "👋", "#FACC15", "привет пока рука машу", "webp"],
    ["like", "Лайк", "👍", "#C8FF00", "лайк класс супер палец", "webp"],
    ["clap", "Аплодисменты", "👏", "#FACC15", "хлопаю браво молодец", "webp"],
    ["muscle", "Сила", "💪", "#F97316", "сила мощь бицепс спорт", "webp"],
    ["pray", "Спасибо", "🙏", "#FDE047", "спасибо пожалуйста руки", "webp"],
    ["hearthands", "Сердце руками", "🫶", "#F472B6", "сердце руки любовь спасибо", "webp"],
    ["handshake", "Рукопожатие", "🤝", "#22E58B", "сделка союз рукопожатие", "webp"],
    ["skull", "Череп", "💀", "#C084FC", "череп мем смех скелет", "webp"],
    ["clown", "Клоун", "🤡", "#FB7185", "клоун мем шутка кринж", "webp"],
    ["robot", "Робот", "🤖", "#38BDF8", "робот бот ии кибер", "webp"],
  ],
  // 14 Зверята и существа
  animals: [
    ["cat", "Котик", "😺", "#FBBF24", "кот кошка котик мяу", "webp"],
    ["catlove", "Влюблённый кот", "😻", "#F472B6", "кот любовь сердечки", "webp"],
    ["catjoy", "Смеющийся кот", "😹", "#FACC15", "кот смех хаха", "webp"],
    ["dog", "Пёсик", "🐕", "#FBBF24", "собака пёс гав питомец", "webp"],
    ["fox", "Лиса", "🦊", "#FB923C", "лиса лисёнок хитрый", "webp"],
    ["wolf", "Волк", "🐺", "#94A3B8", "волк ауф стая ночь", "webp"],
    ["panda", "Панда", "🐼", "#E2E8F0", "панда мило медведь", "webp"],
    ["unicorn", "Единорог", "🦄", "#E879F9", "единорог магия радуга", "webp"],
    ["frog", "Лягушка", "🐸", "#22E58B", "лягушка жаба пепе", "webp"],
    ["lion", "Лев", "🦁", "#F59E0B", "лев царь сила", "webp"],
    ["dragon", "Дракон", "🐉", "#22E58B", "дракон огонь мощь", "webp"],
    ["phoenix", "Феникс", "🐦‍🔥", "#FF6B00", "феникс огонь птица легенда", "webp"],
    ["butterfly", "Бабочка", "🦋", "#38BDF8", "бабочка красота крылья", "webp"],
    ["penguin", "Пингвин", "🐧", "#38BDF8", "пингвин лёд мило", "webp"],
  ],
  // 14 Вайб, праздники и эффекты
  hype: [
    ["party", "Хлопушка", "🎉", "#F472B6", "праздник ура хлопушка поздравляю", "webp"],
    ["confetti", "Конфетти", "🎊", "#FACC15", "конфетти праздник победа", "webp"],
    ["gift", "Подарок", "🎁", "#FF2E93", "подарок приз розыгрыш", "webp"],
    ["boom", "Взрыв", "💥", "#FF5500", "взрыв бум вау эффект", "webp"],
    ["hundred", "Сотка", "💯", "#FF4D5E", "сто 100 идеально факт", "webp"],
    ["fireworks", "Салют", "🎆", "#FACC15", "фейерверк салют праздник", "webp"],
    ["comet", "Комета", "☄️", "#38BDF8", "комета метеор космос", "webp"],
    ["rainbow", "Радуга", "🌈", "#38BDF8", "радуга цвет ярко", "webp"],
    ["magic", "Хрустальный шар", "🔮", "#C084FC", "магия шар мистика голос", "webp"],
    ["palette", "Волшебная палочка", "🪄", "#F472B6", "цвет магия палочка стиль", "webp"],
    ["music", "Музыка", "🎶", "#00F0FF", "музыка ноты трек звук", "webp"],
    ["camera", "Истории / Фото", "📸", "#C8FF00", "камера фото вспышка история", "webp"],
    ["clover", "Клевер удачи", "🍀", "#22E58B", "клевер удача розыгрыш", "webp"],
    ["cheers", "Шампанское", "🥂", "#FDE047", "тост бокалы шампанское праздник", "webp"],
  ],
};

function buildPremiumEmojis(): PremiumEmojiItem[] {
  const out: PremiumEmojiItem[] = [];
  const order: PremiumEmojiCategoryId[] = [
    "neon",
    "vip",
    "emotions",
    "love",
    "gestures",
    "animals",
    "hype",
  ];
  for (const cat of order) {
    for (const [id, label, fallback, glow, search, ext] of RAW_PE[cat]) {
      out.push({
        id,
        label,
        fallback,
        src: `/emojis/pe-${id}.${ext}`,
        glow,
        category: cat,
        search: `${id} ${label} ${search} ${fallback}`.toLowerCase(),
      });
    }
  }
  return out;
}

// Exactly 100 studio-animated Premium emojis/reactions (20 neon + 12 vip + 18 emotions + 12 love + 10 gestures + 14 animals + 14 hype = 100)
export const PREMIUM_EMOJIS: PremiumEmojiItem[] = buildPremiumEmojis();
export const PREMIUM_EMOJIS_COUNT = PREMIUM_EMOJIS.length; // 100
export const NEON_PREMIUM_EMOJIS: PremiumEmojiItem[] = PREMIUM_EMOJIS.filter(
  (e) => e.category === "neon"
);

export const PREMIUM_EMOJI_BY_ID = new Map<string, PremiumEmojiItem>(
  PREMIUM_EMOJIS.map((item) => [item.id, item])
);

export const PREMIUM_EMOJI_TOKEN_RE = /\[pe:([a-z0-9_-]{2,24})\]/gi;

/**
 * Parses a Premium reaction key in format "pe:<id>" or "[pe:<id>]" and returns the item if valid.
 */
export function parsePremiumReaction(raw: unknown): PremiumEmojiItem | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  const match = trimmed.match(/^\[?pe:([a-z0-9_-]{2,24})\]?$/i);
  if (!match) return null;
  return PREMIUM_EMOJI_BY_ID.get(match[1].toLowerCase()) ?? null;
}

export function toPremiumReactionKey(id: string): string {
  return `pe:${id.toLowerCase()}`;
}

/**
 * Keeps valid [pe:id] tokens only for Premium users (and official bot).
 * For non-Premium users, replaces [pe:id] with plain standard Unicode emoji fallback.
 */
export function sanitizePremiumEmojis(raw: string, allowPremium: boolean): string {
  if (!raw) return "";
  return raw.replace(PREMIUM_EMOJI_TOKEN_RE, (_, idRaw: string) => {
    const id = idRaw.toLowerCase();
    const item = PREMIUM_EMOJI_BY_ID.get(id);
    if (!item) return "";
    return allowPremium ? `[pe:${item.id}]` : item.fallback;
  });
}

/**
 * Converts [pe:id] tokens to clean plain Unicode emojis for sidebar previews, push notifications, and copy-text.
 */
export function replacePremiumEmojisWithFallback(raw: string): string {
  if (!raw) return "";
  return raw.replace(PREMIUM_EMOJI_TOKEN_RE, (_, idRaw: string) => {
    const item = PREMIUM_EMOJI_BY_ID.get(idRaw.toLowerCase());
    return item ? item.fallback : "";
  });
}

export function hasPremiumEmojis(raw: string | null | undefined): boolean {
  if (!raw) return false;
  return /\[pe:[a-z0-9_-]{2,24}\]/i.test(raw);
}
