// Colours and presets, shared by every screen. Labels are English here and
// translated where they are shown (core/i18n.ts).

/** Answer tiles: shape + colour, in option order. */
export const OPTION_STYLES = [
  { shape: "triangle", color: "#E4312B", label: "A" },
  { shape: "diamond", color: "#2E76D2", label: "B" },
  { shape: "circle", color: "#E8A202", label: "C" },
  { shape: "square", color: "#2F9E44", label: "D" },
] as const;

export type OptionShape = (typeof OPTION_STYLES)[number]["shape"];

/** The avatars this app ships with (public/avatars/<id>.svg); each one goes to a single player per game. */
export const AVATARS = [
  { id: "fox", label: "Fox" },
  { id: "panda", label: "Panda" },
  { id: "frog", label: "Frog" },
  { id: "owl", label: "Owl" },
  { id: "koala", label: "Koala" },
  { id: "duck", label: "Duck" },
  { id: "cat", label: "Cat" },
  { id: "penguin", label: "Penguin" },
  { id: "lion", label: "Lion" },
  { id: "rabbit", label: "Rabbit" },
  { id: "bear", label: "Bear" },
  { id: "pig", label: "Pig" },
  { id: "monkey", label: "Monkey" },
  { id: "mouse", label: "Mouse" },
  { id: "tiger", label: "Tiger" },
  { id: "hedgehog", label: "Hedgehog" },
] as const;

/** Stickers that pop up next to the verdict (public/stickers/<id>.svg). */
export const STICKERS = [
  { id: "bullseye", kind: "correct", label: "Bullseye" },
  { id: "fire", kind: "correct", label: "On fire" },
  { id: "trophy", kind: "correct", label: "Trophy" },
  { id: "popcorn", kind: "any", label: "Popcorn" },
  { id: "oops", kind: "wrong", label: "Oops" },
  { id: "cloud", kind: "wrong", label: "Rain cloud" },
] as const;

export const TEAM_PRESETS = [
  { name: "Night Owls", emoji: "🦉", color: "#8E44AD" },
  { name: "Quick Foxes", emoji: "🦊", color: "#E9762B" },
  { name: "Polar Bears", emoji: "🐻‍❄️", color: "#2E76D2" },
  { name: "Sleepy Koalas", emoji: "🐨", color: "#1F7A4D" },
  { name: "Tigers", emoji: "🐯", color: "#E8A202" },
  { name: "Duck Squad", emoji: "🦆", color: "#E4312B" },
];

/** The coloured dots between title letters. */
export const DOT_COLORS = ["#E4312B", "#F4C430", "#2E76D2"];
