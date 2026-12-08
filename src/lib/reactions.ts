export type ReactionAnimation =
  | "neon-pulse"
  | "bounce"
  | "heartbeat"
  | "float"
  | "wiggle"
  | "spin-glow"
  | "pop"
  | "shake";

export type ReactionCategoryId =
  | "neon"
  | "trending"
  | "emotions"
  | "love"
  | "gestures"
  | "animals"
  | "vibe";

export interface AnimatedReaction {
  id: string;
  emoji: string;
  label: string;
  category: ReactionCategoryId;
  anim: ReactionAnimation;
  glow: string;
  search: string;
}

export const REACTION_CATEGORY_META: Array<{
  id: ReactionCategoryId;
  label: string;
  icon: string;
}> = [
  { id: "neon", label: "Неон", icon: "⚡" },
  { id: "trending", label: "Тренды", icon: "🔥" },
  { id: "emotions", label: "Эмоции", icon: "😂" },
  { id: "love", label: "Любовь", icon: "❤️" },
  { id: "gestures", label: "Жесты", icon: "👏" },
  { id: "animals", label: "Зверята", icon: "🐱" },
  { id: "vibe", label: "Вайб", icon: "🚀" },
];

type RawEntry = [string, string, ReactionAnimation, string, string];

const RAW_BY_CATEGORY: Record<ReactionCategoryId, RawEntry[]> = {
  // 22 Neon reactions
  neon: [
    ["⚡", "Неон-молния", "neon-pulse", "#C8FF00", "молния неон энергия заряд"],
    ["✨", "Неон-искры", "float", "#C8FF00", "искры сияние магия неон"],
    ["💎", "Кибер-алмаз", "neon-pulse", "#38BDF8", "алмаз кристалл бриллиант неон"],
    ["🌟", "Сияющая звезда", "spin-glow", "#FDE047", "звезда неон сияние топ"],
    ["💫", "Комета-неон", "spin-glow", "#A78BFA", "комета звезда космос неон"],
    ["💥", "Взрыв неона", "pop", "#FF7A59", "взрыв бум вау эффект"],
    ["🔮", "Хрустальный шар", "neon-pulse", "#C084FC", "шар магия неон мистика"],
    ["🌈", "Неон-радуга", "float", "#38BDF8", "радуга спектр цвет неон"],
    ["🌌", "Галактика", "spin-glow", "#8B7CFF", "галактика космос звёзды неон"],
    ["☄️", "Метеор", "shake", "#38BDF8", "метеор комета огонь скорость"],
    ["🔋", "Полный заряд", "neon-pulse", "#22E58B", "батарея заряд энергия лайм"],
    ["💡", "Идея-неон", "neon-pulse", "#C8FF00", "лампочка идея свет гений"],
    ["🔆", "Яркость", "spin-glow", "#FACC15", "яркость свет неон солнце"],
    ["🪩", "Диско-шар", "spin-glow", "#F472B6", "диско шар вечеринка неон"],
    ["🧪", "Неон-зелье", "wiggle", "#22E58B", "зелье кислота химия лайм"],
    ["☢️", "Токсик-лайм", "spin-glow", "#C8FF00", "радиация лайм кислота неон"],
    ["💠", "Неон-ромб", "neon-pulse", "#38BDF8", "ромб кристалл кибер синий"],
    ["🧿", "Кибер-глаз", "neon-pulse", "#60A5FA", "глаз амулет защита неон"],
    ["👾", "Неон-пиксель", "bounce", "#A78BFA", "пиксель игра аркада пришелец"],
    ["🤖", "Кибер-бот", "wiggle", "#38BDF8", "робот бот ии кибер"],
    ["🛸", "НЛО-неон", "float", "#22E58B", "нло тарелка космос неон"],
    ["🎇", "Бенгальский огонь", "pop", "#FDE047", "фейерверк искры праздник"],
  ],
  // 22 Trending reactions
  trending: [
    ["🔥", "Огонь", "bounce", "#FF7A59", "огонь топ пушка пламя жара"],
    ["💯", "Сотка", "pop", "#FF4D5E", "сто 100 идеально факт"],
    ["👑", "Корона", "float", "#FACC15", "корона король топ босс"],
    ["🗿", "Моаи", "pop", "#94A3B8", "моаи база сигма мем"],
    ["💀", "Череп", "shake", "#E2E8F0", "череп ржу смех мем"],
    ["🤡", "Клоун", "wiggle", "#FB7185", "клоун кринж мем шутка"],
    ["🫠", "Тающий", "float", "#FBBF24", "таю жара неловко мем"],
    ["🫡", "Салют", "pop", "#22E58B", "салют принял честь респект"],
    ["🥶", "Ледяной", "shake", "#38BDF8", "холод лёд круто фриз"],
    ["🥵", "Жарко", "neon-pulse", "#FF4D5E", "жарко огонь горячо"],
    ["🤯", "Взрыв мозга", "pop", "#F97316", "взрыв мозга шок вау"],
    ["😈", "Демон", "wiggle", "#A855F7", "демон чёрт дерзкий"],
    ["👻", "Призрак", "float", "#E2E8F0", "призрак буу хэллоуин"],
    ["👽", "Инопланетянин", "float", "#22E58B", "пришелец космос мем"],
    ["💩", "Какашка", "bounce", "#A16207", "мем смешно прикол"],
    ["🥸", "Маскировка", "wiggle", "#FBBF24", "маскировка шпион мем"],
    ["🫣", "Подглядывает", "wiggle", "#FBBF24", "стыдно смотрю кринж"],
    ["🤑", "Деньги", "bounce", "#22E58B", "деньги баксы богатый кэш"],
    ["🚀", "Ракета", "float", "#C8FF00", "ракета взлёт старт туземун"],
    ["🏆", "Кубок", "bounce", "#FACC15", "кубок победа чемпион"],
    ["🎉", "Хлопушка", "pop", "#F472B6", "праздник ура поздравляю"],
    ["🚨", "Сирена", "neon-pulse", "#FF4D5E", "сирена тревога срочно"],
  ],
  // 26 Emotions
  emotions: [
    ["😂", "Слёзы смеха", "bounce", "#FACC15", "смех хаха ржу слёзы"],
    ["🤣", "Катаюсь", "shake", "#FACC15", "смех лол катаюсь"],
    ["😀", "Улыбка", "pop", "#FACC15", "улыбка радость привет"],
    ["😁", "Сияющая улыбка", "bounce", "#FACC15", "улыбка счастье"],
    ["😆", "Хохот", "shake", "#FACC15", "смех хохот весело"],
    ["😅", "Неловкий смех", "wiggle", "#38BDF8", "неловко пот смех"],
    ["😊", "Милая улыбка", "float", "#FBBF24", "мило тепло спасибо"],
    ["😇", "Ангел", "float", "#38BDF8", "ангел нимб добрый"],
    ["🙃", "Перевёртыш", "wiggle", "#FBBF24", "сарказм ирония улыбка"],
    ["😉", "Подмигнул", "pop", "#FBBF24", "подмигнуть флирт"],
    ["😎", "Крутой", "neon-pulse", "#C8FF00", "крутой очки стиль"],
    ["🤩", "Восторг", "neon-pulse", "#FACC15", "восторг звёзды супер"],
    ["🥳", "Вечеринка", "bounce", "#F472B6", "праздник др веселье"],
    ["😜", "Язык", "wiggle", "#FBBF24", "шутка язык дурачество"],
    ["🤪", "Безумие", "shake", "#F472B6", "безумие крейзи угар"],
    ["🤔", "Задумался", "wiggle", "#FBBF24", "думаю вопрос хм"],
    ["🤨", "Скепсис", "pop", "#FBBF24", "бровь сомнение скала"],
    ["🙄", "Закатил глаза", "wiggle", "#94A3B8", "глаза устал скучно"],
    ["😬", "Гримаса", "shake", "#FBBF24", "ой неловко упс"],
    ["🥺", "Умоляющий", "heartbeat", "#60A5FA", "мило пожалуйста глазки"],
    ["😭", "Плачу", "shake", "#38BDF8", "плачу грусть слёзы"],
    ["😡", "Злость", "shake", "#FF4D5E", "злой бесит гнев"],
    ["😱", "Крик ужаса", "pop", "#38BDF8", "шок страх крик ужас"],
    ["😴", "Сплю", "float", "#818CF8", "сон сплю устал"],
    ["🤗", "Обнимашки", "bounce", "#FBBF24", "обнимаю тепло дружба"],
    ["🤫", "Тишина", "pop", "#94A3B8", "тихо секрет тсс"],
  ],
  // 20 Love & Hearts
  love: [
    ["❤️", "Красное сердце", "heartbeat", "#FF4D5E", "сердце любовь лайк"],
    ["💚", "Лайм-сердце", "heartbeat", "#C8FF00", "зелёное сердце лайм любовь"],
    ["💜", "Фиолетовое сердце", "heartbeat", "#A78BFA", "фиолетовое сердце неон"],
    ["💙", "Синее сердце", "heartbeat", "#38BDF8", "синее сердце любовь"],
    ["🩷", "Розовое сердце", "heartbeat", "#F472B6", "розовое сердце нежность"],
    ["🩵", "Голубое сердце", "heartbeat", "#22D3EE", "голубое сердце лёд"],
    ["💛", "Жёлтое сердце", "heartbeat", "#FACC15", "жёлтое сердце дружба"],
    ["🧡", "Оранжевое сердце", "heartbeat", "#FB923C", "оранжевое сердце тепло"],
    ["🖤", "Чёрное сердце", "heartbeat", "#94A3B8", "чёрное сердце стиль готика"],
    ["🤍", "Белое сердце", "heartbeat", "#F8FAFC", "белое сердце чистота"],
    ["❤️‍🔥", "Сердце в огне", "heartbeat", "#FF7A59", "страсть огонь любовь"],
    ["❤️‍🩹", "Исцеление", "float", "#FB7185", "поддержка сердце забота"],
    ["💔", "Разбитое сердце", "shake", "#FF4D5E", "разбито грусть боль"],
    ["💖", "Сияющее сердце", "neon-pulse", "#F472B6", "сияние сердце любовь"],
    ["💘", "Стрела Купидона", "pop", "#FB7185", "стрела влюбился купидон"],
    ["💝", "Сердце с бантом", "bounce", "#F472B6", "подарок любовь сердце"],
    ["😍", "Влюблён", "heartbeat", "#FB7185", "влюблён обожаю красота"],
    ["🥰", "В сердечках", "float", "#F472B6", "любовь милота обожаю"],
    ["💋", "Поцелуй", "pop", "#FB7185", "поцелуй губы чмок"],
    ["🌹", "Роза", "float", "#F43F5E", "роза цветок романтика"],
  ],
  // 20 Gestures
  gestures: [
    ["👍", "Лайк", "pop", "#C8FF00", "лайк супер класс да"],
    ["👎", "Дизлайк", "pop", "#FF4D5E", "дизлайк нет плохо"],
    ["👏", "Аплодисменты", "bounce", "#FACC15", "хлопаю браво молодец"],
    ["🙌", "Руки вверх", "bounce", "#C8FF00", "ура победа руки"],
    ["🤝", "Рукопожатие", "pop", "#22E58B", "сделка союз согласен"],
    ["💪", "Сила", "pop", "#F97316", "сила мощь качок"],
    ["🙏", "Спасибо", "float", "#FDE047", "спасибо пожалуйста молитва"],
    ["👌", "Окей", "pop", "#22E58B", "ок идеально отлично"],
    ["🤌", "Шедевр", "wiggle", "#FBBF24", "итальянец шедевр топ"],
    ["✌️", "Победа", "wiggle", "#C8FF00", "мир победа пис"],
    ["🤞", "Удачи", "wiggle", "#22E58B", "удача пальцы держу"],
    ["🫰", "Сердечко пальцами", "heartbeat", "#F472B6", "деньги любовь пальцы"],
    ["🤟", "Люблю рок", "bounce", "#A78BFA", "рок любовь жест"],
    ["🤘", "Коза", "shake", "#FF7A59", "рок драйв метал"],
    ["🤙", "Шака", "wiggle", "#38BDF8", "шака чилл звони"],
    ["👋", "Привет", "wiggle", "#FACC15", "привет пока рука"],
    ["🫶", "Сердце руками", "heartbeat", "#F472B6", "любовь руки спасибо"],
    ["👀", "Глаза", "wiggle", "#E2E8F0", "смотрю вижу интересно"],
    ["🧠", "Мозг", "neon-pulse", "#F472B6", "мозг ум гений iq"],
    ["🫵", "Ты!", "pop", "#C8FF00", "ты указатель внимание"],
  ],
  // 20 Animals
  animals: [
    ["🐱", "Котик", "bounce", "#FBBF24", "кот кошка мяу"],
    ["😻", "Влюблённый кот", "heartbeat", "#F472B6", "кот любовь мило"],
    ["😹", "Смеющийся кот", "shake", "#FACC15", "кот смех мем"],
    ["🐶", "Пёсик", "bounce", "#FBBF24", "собака пёс гав"],
    ["🦊", "Лиса", "wiggle", "#FB923C", "лиса хитрый огонь"],
    ["🐼", "Панда", "float", "#E2E8F0", "панда мило медведь"],
    ["🐸", "Лягушка", "bounce", "#22E58B", "лягушка пепе жаба"],
    ["🦁", "Лев", "pop", "#F59E0B", "лев царь сила"],
    ["🦄", "Единорог", "float", "#E879F9", "единорог магия радуга"],
    ["🐧", "Пингвин", "wiggle", "#38BDF8", "пингвин лёд линукс"],
    ["🐺", "Волк", "neon-pulse", "#94A3B8", "волк ауф стая"],
    ["🦈", "Акула", "wiggle", "#38BDF8", "акула бизнес хищник"],
    ["🐙", "Осьминог", "float", "#FB7185", "осьминог море"],
    ["🦋", "Бабочка", "float", "#38BDF8", "бабочка красота неон"],
    ["🐲", "Дракон", "neon-pulse", "#22E58B", "дракон огонь мощь"],
    ["🦖", "Ти-рекс", "bounce", "#22E58B", "динозавр рекс"],
    ["🦍", "Горилла", "pop", "#94A3B8", "горилла сила мем"],
    ["🦉", "Сова", "wiggle", "#A78BFA", "сова ночь мудрость"],
    ["🐍", "Змея", "wiggle", "#22E58B", "змея питон хитрость"],
    ["🐝", "Пчела", "float", "#FACC15", "пчела мёд работа"],
  ],
  // 20 Vibe / Gaming / Lifestyle
  vibe: [
    ["🎮", "Геймпад", "bounce", "#8B7CFF", "игра геймер джойстик"],
    ["🎧", "Наушники", "neon-pulse", "#38BDF8", "музыка наушники бит"],
    ["🎵", "Нота", "float", "#C8FF00", "музыка трек звук"],
    ["🎸", "Гитара", "wiggle", "#FF7A59", "гитара рок концерт"],
    ["🎤", "Микрофон", "bounce", "#F472B6", "микрофон голос песня"],
    ["🎬", "Кино", "pop", "#E2E8F0", "кино фильм съёмка"],
    ["📸", "Камера", "pop", "#FACC15", "фото камера вспышка"],
    ["💻", "Ноутбук", "neon-pulse", "#38BDF8", "код ноутбук работа"],
    ["🎯", "В яблочко", "pop", "#FF4D5E", "цель точно попадание"],
    ["🎁", "Подарок", "bounce", "#C8FF00", "подарок приз розыгрыш"],
    ["🎊", "Конфетти", "pop", "#F472B6", "конфетти праздник победа"],
    ["🥇", "Золото", "neon-pulse", "#FACC15", "медаль первое место"],
    ["🎲", "Кубик", "spin-glow", "#E2E8F0", "кубик рандом удача"],
    ["☕", "Кофе", "float", "#D97706", "кофе утро работа"],
    ["🍕", "Пицца", "wiggle", "#FB923C", "пицца еда вкусно"],
    ["🥂", "Шампанское", "bounce", "#FDE047", "тост праздник бокалы"],
    ["🌙", "Луна", "float", "#FDE047", "луна ночь вайб"],
    ["⭐", "Звезда", "spin-glow", "#FACC15", "звезда избранное"],
    ["🍀", "Клевер", "float", "#22E58B", "удача клевер розыгрыш"],
    ["💸", "Деньги с крыльями", "float", "#22E58B", "деньги донат трата"],
  ],
};

function stripVariationSelectors(str: string): string {
  return str.replace(/\uFE0F/g, "");
}

function buildReactions(): AnimatedReaction[] {
  const result: AnimatedReaction[] = [];
  const seen = new Set<string>();
  const categories: ReactionCategoryId[] = [
    "neon",
    "trending",
    "emotions",
    "love",
    "gestures",
    "animals",
    "vibe",
  ];

  for (const cat of categories) {
    for (const [emoji, label, anim, glow, search] of RAW_BY_CATEGORY[cat]) {
      const key = stripVariationSelectors(emoji);
      if (seen.has(key)) continue;
      seen.add(key);
      const code = Array.from(key)
        .map((c) => (c.codePointAt(0) ?? 0).toString(16))
        .join("-");
      result.push({
        id: `rx_${code}`,
        emoji,
        label,
        category: cat,
        anim,
        glow,
        search: `${label} ${search} ${emoji}`.toLowerCase(),
      });
    }
  }
  return result;
}

// Total: 22 + 22 + 26 + 20 + 20 + 20 + 20 = 150 unique animated reactions
export const ANIMATED_REACTIONS: AnimatedReaction[] = buildReactions();
export const ANIMATED_REACTIONS_COUNT = ANIMATED_REACTIONS.length; // 150

export const ANIMATED_REACTION_BY_EMOJI = new Map<string, AnimatedReaction>();
export const ANIMATED_REACTION_BY_ID = new Map<string, AnimatedReaction>();
export const ANIMATED_REACTION_BY_BARE = new Map<string, AnimatedReaction>();

for (const rx of ANIMATED_REACTIONS) {
  ANIMATED_REACTION_BY_EMOJI.set(rx.emoji, rx);
  ANIMATED_REACTION_BY_ID.set(rx.id, rx);
  ANIMATED_REACTION_BY_BARE.set(stripVariationSelectors(rx.emoji), rx);
}

export function findAnimatedReaction(input: string): AnimatedReaction | null {
  if (!input) return null;
  const trimmed = input.trim();
  return (
    ANIMATED_REACTION_BY_EMOJI.get(trimmed) ??
    ANIMATED_REACTION_BY_ID.get(trimmed) ??
    ANIMATED_REACTION_BY_BARE.get(stripVariationSelectors(trimmed)) ??
    null
  );
}

/**
 * Safely normalizes an incoming reaction value (supports all 150 animated reactions,
 * ZWJ sequences, variation selectors, and rx_* IDs without corrupting UTF-16 surrogate pairs).
 */
export function normalizeReactionEmoji(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const known = findAnimatedReaction(trimmed);
  if (known) return known.emoji;

  // Fallback: take a single grapheme cluster safely via Intl.Segmenter or Array.from
  if (typeof Intl !== "undefined" && typeof Intl.Segmenter === "function") {
    const seg = new Intl.Segmenter("ru", { granularity: "grapheme" });
    const first = seg.segment(trimmed)[Symbol.iterator]().next().value?.segment;
    if (first && first.length <= 32) {
      const matched = findAnimatedReaction(first);
      if (matched) return matched.emoji;
      if (/\p{Extended_Pictographic}/u.test(first)) return first;
    }
  }
  const codepoints = Array.from(trimmed);
  if (codepoints.length <= 8 && /\p{Extended_Pictographic}/u.test(trimmed)) {
    return trimmed;
  }
  return null;
}

/**
 * Extracts all known animated reactions (out of 150) from arbitrary message text.
 * Fixes bot animated-emoji bug where surrogate pairs / ZWJ sequences (like ❤️‍🔥)
 * or rx_* tokens failed to parse or crashed.
 */
export function extractAnimatedReactionsFromText(text: string): AnimatedReaction[] {
  if (!text || typeof text !== "string") return [];
  const found: AnimatedReaction[] = [];
  const seenIds = new Set<string>();

  // 1. Check explicit :rx_xxx: or rx_xxx tokens if passed by bots/clients
  const tokenMatches = text.match(/rx_[0-9a-f-]+/gi) ?? [];
  for (const tok of tokenMatches) {
    const rx = ANIMATED_REACTION_BY_ID.get(tok.toLowerCase());
    if (rx && !seenIds.has(rx.id)) {
      seenIds.add(rx.id);
      found.push(rx);
    }
  }

  // 2. Scan grapheme clusters safely (preserves ZWJ emojis like ❤️‍🔥, ❤️‍🩹 and VS16)
  if (typeof Intl !== "undefined" && typeof Intl.Segmenter === "function") {
    const seg = new Intl.Segmenter("ru", { granularity: "grapheme" });
    for (const part of seg.segment(text)) {
      const rx = findAnimatedReaction(part.segment);
      if (rx && !seenIds.has(rx.id)) {
        seenIds.add(rx.id);
        found.push(rx);
      }
    }
  } else {
    // Fallback matching longest emojis first
    const sorted = [...ANIMATED_REACTIONS].sort((a, b) => b.emoji.length - a.emoji.length);
    const bareText = stripVariationSelectors(text);
    for (const rx of sorted) {
      if (bareText.includes(stripVariationSelectors(rx.emoji)) && !seenIds.has(rx.id)) {
        seenIds.add(rx.id);
        found.push(rx);
      }
    }
  }

  return found;
}

export const QUICK_REACTION_LIST = ["⚡", "🔥", "❤️", "😂", "💎", "👍"];
