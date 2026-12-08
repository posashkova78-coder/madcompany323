export type StickerFxStyle =
  | "neon-tube"
  | "float-glow"
  | "bounce-pop"
  | "heartbeat-aura"
  | "tilt-3d"
  | "cyber-pulse";

export interface StickerItem {
  id: string;
  title: string;
  emoji: string;
  src: string;
  isNeon?: boolean;
  fx: StickerFxStyle;
  glow: string;
}

export interface StickerPack {
  id: string;
  title: string;
  icon: string;
  badge?: string;
  stickers: StickerItem[];
}

export const NEON_PRO_STICKERS: StickerItem[] = [
  { id: "neon-mc", title: "MC Неон", emoji: "⚡", src: "/stickers/neon/neon-mc.svg", isNeon: true, fx: "neon-tube", glow: "#C8FF00" },
  { id: "neon-bolt", title: "Кибер-Молния", emoji: "⚡", src: "/stickers/neon/neon-bolt.svg", isNeon: true, fx: "neon-tube", glow: "#C8FF00" },
  { id: "neon-heart", title: "Пульс Сердца", emoji: "❤️‍🔥", src: "/stickers/neon/neon-heart.svg", isNeon: true, fx: "neon-tube", glow: "#FF2E93" },
  { id: "neon-fire", title: "Неон-Пламя", emoji: "🔥", src: "/stickers/neon/neon-fire.svg", isNeon: true, fx: "neon-tube", glow: "#FF6B00" },
  { id: "neon-crown", title: "Корона VIP", emoji: "👑", src: "/stickers/neon/neon-crown.svg", isNeon: true, fx: "neon-tube", glow: "#FFE600" },
  { id: "neon-cat", title: "Кибер-Кот", emoji: "🐱", src: "/stickers/neon/neon-cat.svg", isNeon: true, fx: "neon-tube", glow: "#A855F7" },
  { id: "neon-diamond", title: "3D Алмаз", emoji: "💎", src: "/stickers/neon/neon-diamond.svg", isNeon: true, fx: "neon-tube", glow: "#00F0FF" },
  { id: "neon-skull", title: "Неон-Череп", emoji: "💀", src: "/stickers/neon/neon-skull.svg", isNeon: true, fx: "neon-tube", glow: "#00FFA3" },
  { id: "neon-rocket", title: "Ракета Неон", emoji: "🚀", src: "/stickers/neon/neon-rocket.svg", isNeon: true, fx: "neon-tube", glow: "#00F0FF" },
  { id: "neon-100", title: "Неон 100", emoji: "💯", src: "/stickers/neon/neon-100.svg", isNeon: true, fx: "neon-tube", glow: "#FF2E93" },
  { id: "neon-top", title: "Вывеска TOP", emoji: "🏆", src: "/stickers/neon/neon-top.svg", isNeon: true, fx: "neon-tube", glow: "#C8FF00" },
  { id: "neon-gg", title: "Вывеска GG", emoji: "🎮", src: "/stickers/neon/neon-gg.svg", isNeon: true, fx: "neon-tube", glow: "#A855F7" },
  { id: "neon-ufo", title: "НЛО Луч", emoji: "🛸", src: "/stickers/neon/neon-ufo.svg", isNeon: true, fx: "neon-tube", glow: "#22E58B" },
  { id: "neon-eye", title: "Кибер-Глаз", emoji: "👁️", src: "/stickers/neon/neon-eye.svg", isNeon: true, fx: "neon-tube", glow: "#00F0FF" },
  { id: "neon-boom", title: "BOOM!", emoji: "💥", src: "/stickers/neon/neon-boom.svg", isNeon: true, fx: "neon-tube", glow: "#FF5500" },
  { id: "neon-headphones", title: "Бит-Наушники", emoji: "🎧", src: "/stickers/neon/neon-headphones.svg", isNeon: true, fx: "neon-tube", glow: "#00F0FF" },
  { id: "neon-trophy", title: "Кубок Чемпиона", emoji: "🏆", src: "/stickers/neon/neon-trophy.svg", isNeon: true, fx: "neon-tube", glow: "#FFE600" },
  { id: "neon-ghost", title: "Неон-Призрак", emoji: "👻", src: "/stickers/neon/neon-ghost.svg", isNeon: true, fx: "neon-tube", glow: "#C084FC" },
  { id: "neon-love", title: "Вывеска LOVE", emoji: "💖", src: "/stickers/neon/neon-love.svg", isNeon: true, fx: "neon-tube", glow: "#FF2E93" },
  { id: "neon-wow", title: "Вывеска WOW!", emoji: "🤩", src: "/stickers/neon/neon-wow.svg", isNeon: true, fx: "neon-tube", glow: "#00F0FF" },
];

const FX_CYCLE: StickerFxStyle[] = [
  "float-glow",
  "bounce-pop",
  "tilt-3d",
  "cyber-pulse",
];

function makeEmojiPack(
  id: string,
  title: string,
  icon: string,
  emojis: string,
  glows: string[],
  defaultFx?: StickerFxStyle
): StickerPack {
  const unique = Array.from(new Set(emojis.split(/\s+/).filter(Boolean)));
  return {
    id,
    title,
    icon,
    stickers: unique.map((emoji, idx) => {
      const code = Array.from(emoji)
        .filter((ch) => ch.codePointAt(0) !== 65039)
        .map((ch) => (ch.codePointAt(0) ?? 0).toString(16))
        .join("-");
      return {
        id: code,
        title: `Аним. стикер ${emoji}`,
        emoji,
        src: `/stickers/${code}.svg`,
        fx: defaultFx ?? FX_CYCLE[idx % FX_CYCLE.length],
        glow: glows[idx % glows.length],
      };
    }),
  };
}

export const STICKER_PACKS: StickerPack[] = [
  {
    id: "neon-pro",
    title: "Неон PRO",
    icon: "⚡",
    badge: "VIP",
    stickers: NEON_PRO_STICKERS,
  },
  makeEmojiPack(
    "reactions",
    "Сияние FX",
    "🔥",
    "🔥 ⚡ ✨ 💎 💯 🎉 ❤️ 💝 💖 💗 💚 💙 💜 🌈 ⭐ 🌟 💫 💥 🌙 ☀️ 👑 🎯 🎊 🏆",
    ["#C8FF00", "#FF2E93", "#00F0FF", "#FFE600", "#A855F7", "#22E58B"],
    "cyber-pulse"
  ),
  makeEmojiPack(
    "faces",
    "Эмоции 3D",
    "🥳",
    "🥳 😎 🤩 😍 😂 🤣 😅 😊 😇 😉 😘 😋 😜 🤪 🤔 🤨 😬 🥺 😭 😡 😱 😴 🤗 🤫 😏 🥹",
    ["#FFE600", "#C8FF00", "#38BDF8", "#F472B6"],
    "bounce-pop"
  ),
  makeEmojiPack(
    "animals",
    "Зверята FX",
    "🐱",
    "🐱 🐶 🐼 🦊 🐸 🐻 🐨 🦁 🐯 🐵 🐧 🐰 🦄 🐝 🦋 🦉 🦕 🐲 🦖 🐙 🐳 🦈 🐺 🦜",
    ["#22E58B", "#00F0FF", "#F472B6", "#C8FF00"],
    "float-glow"
  ),
  makeEmojiPack(
    "memes",
    "Мемы FX",
    "💀",
    "💀 🤡 👽 👾 🗿 🫠 🥸 🤖 🫣 🤯 🤑 😈 👻 🙈 🍌 🍕 🦍 🥂 🥴 🐍 🧟 🧠 🎭 🚨 🥶 🫡",
    ["#A855F7", "#C8FF00", "#FF4D5E", "#00F0FF"],
    "tilt-3d"
  ),
  makeEmojiPack(
    "life",
    "Вайб FX",
    "🚀",
    "🚀 🛸 🎮 🎧 🎸 🎤 🎬 📷 💻 💡 🥇 🏆 🧋 ☕ 🍔 🍣 🎂 🍩 🏖️ ✈️ 🚗 🛹 ⚽ 🎲",
    ["#00F0FF", "#C8FF00", "#A855F7", "#22E58B"],
    "float-glow"
  ),
];

const STICKER_BY_SRC = new Map<string, StickerItem>();
for (const pack of STICKER_PACKS) {
  for (const st of pack.stickers) {
    STICKER_BY_SRC.set(st.src, st);
  }
}

export function getStickerMetaByUrl(url: string | null | undefined): StickerItem | null {
  if (!url) return null;
  const clean = url.split("?")[0];
  return STICKER_BY_SRC.get(clean) ?? null;
}
