const MAP_QUERY = "Quantum Galaxy, Nadakkapadam, Changanassery, Kerala 686536";

export const LOUNGE = {
  name: "Quantum Galaxy",
  tagline: "A private PS5 and VR room in Changanassery.",
  phone: "+91 90370 04160",
  phoneHref: "tel:+919037004160",
  whatsapp: "https://wa.me/919037004160",
  instagram: "https://www.instagram.com/quantumgalaxy.in/",
  instagramHandle: "@quantumgalaxy.in",
  address: {
    line1: "Nadakkapadam",
    line2: "Changanassery, Kerala 686536",
    maps: `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(MAP_QUERY)}`,
    mapEmbed: `https://www.google.com/maps?q=${encodeURIComponent(MAP_QUERY)}&z=16&output=embed`,
  },
  hours: [
    { label: "Bookings", value: "4\u00a0pm – midnight" },
    { label: "Café", value: "3:30\u00a0pm – midnight" },
    { label: "Last start", value: "11\u00a0pm" },
  ],
  room: {
    size: "6 m × 4.2 m",
    seats: 4,
    station: "PS5-01",
    vrStation: "VR-01",
  },
} as const;

export const OPEN_HOUR = 16;
export const CLOSE_HOUR = 24;

export const AVATARS = [
  "knight",
  "visor",
  "arcanist",
  "corsair",
  "shinobi",
  "tiger",
  "visitor",
  "reaper",
  "wyrm",
  "orbiter",
  "raider",
  "oni",
  "phoenix",
  "wolf",
  "imp",
] as const;
export type AvatarId = (typeof AVATARS)[number];

export const AVATAR_LABELS: Record<AvatarId, string> = {
  knight: "Knight",
  visor: "Visor",
  arcanist: "Arcanist",
  corsair: "Corsair",
  shinobi: "Shinobi",
  tiger: "Tiger",
  visitor: "Visitor",
  reaper: "Reaper",
  wyrm: "Wyrm",
  orbiter: "Orbiter",
  raider: "Raider",
  oni: "Oni",
  phoenix: "Phoenix",
  wolf: "Wolf",
  imp: "Imp",
};

export function avatarUrl(id?: string | null): string {
  const safe = AVATARS.includes((id || "") as AvatarId)
    ? (id as AvatarId)
    : "knight";
  return `/images/avatars/${safe}.jpg`;
}

export type Game = {
  slug: string;
  title: string;
  genre: string;
  players: string;
  recommendedPlayers: number;
};

export const GAMES: Game[] = [
  { slug: "fc26", title: "EA Sports FC 26", genre: "Football", players: "1–4", recommendedPlayers: 2 },
  { slug: "mk1", title: "Mortal Kombat 1", genre: "Fighting", players: "1–2", recommendedPlayers: 2 },
  { slug: "wwe2k26", title: "WWE 2K26", genre: "Fighting", players: "1–4", recommendedPlayers: 4 },
  { slug: "gt7", title: "Gran Turismo 7", genre: "Racing", players: "1–2", recommendedPlayers: 2 },
  { slug: "ufc5", title: "UFC 5", genre: "Fighting", players: "1–2", recommendedPlayers: 2 },
  { slug: "gtav", title: "GTA V", genre: "Open world", players: "1–4", recommendedPlayers: 2 },
  { slug: "gtavi", title: "GTA VI", genre: "Open world", players: "1–4", recommendedPlayers: 2 },
  { slug: "spiderman2", title: "Marvel's Spider-Man 2", genre: "Action", players: "1", recommendedPlayers: 1 },
  { slug: "eldenring", title: "Elden Ring", genre: "Action RPG", players: "1", recommendedPlayers: 1 },
  { slug: "wukong", title: "Black Myth: Wukong", genre: "Action RPG", players: "1", recommendedPlayers: 1 },
];

/** Public tier table for the home page. Discounts are whole percents. */
export const TIERS = [
  { name: "Rookie", xp: 0, discount: 0 },
  { name: "Gamer", xp: 200, discount: 5 },
  { name: "Elite", xp: 500, discount: 10 },
  { name: "Galaxy Legend", xp: 1000, discount: 15 },
] as const;

export const PS5_RATES = [
  { players: 1, rate: 200 },
  { players: 2, rate: 300 },
  { players: 3, rate: 360 },
  { players: 4, rate: 400 },
] as const;

export const PS5_DURATIONS = [60, 120, 180, 240, 300, 360, 420, 480] as const;

/** VR is an add-on to a PS5 booking: 15-minute turns on the one headset,
 *  played during the session. Mirrors PRICING.vr in backend/db.js. */
export const VR_PRICE_PER_TURN = 80;
export const VR_TURN_MINUTES = 15;
export const VR_MAX_TURNS = 4;
export const VR_TURN_OPTIONS = [1, 2, 3, 4] as const;

export const XP_PER_HOUR = 10;
export const XP_PER_FIFTH_BOOKING = 50;

/** Shown only when the tournament API cannot be reached. */
export const CUP_FALLBACK = {
  name: "FC 26 Monthly Cup",
  game: "EA Sports FC 26",
  entry: 150,
  seats: 8,
  format: "Single elimination · 8 players",
  station: "PS5-01",
} as const;

export const CUP_RULES = [
  {
    q: "How do I enter?",
    a: "Sign in and claim a seat on this page, or message the desk. The ₹150 entry is paid at check-in.",
  },
  {
    q: "What if I'm late?",
    a: "Check-in closes 15 minutes before kickoff. Unclaimed seats go to the first player on the waitlist.",
  },
  {
    q: "Which teams are allowed?",
    a: "Any club in EA Sports FC 26 with default squads. No edited rosters or custom tactics files.",
  },
  {
    q: "How long is a match?",
    a: "Twenty-minute slots on PS5-01. First to 2 goals, or the higher score when time runs out. Draws go to penalties.",
  },
  {
    q: "What does the winner get?",
    a: "The prize pool and a permanent spot in the Hall of Fame.",
  },
];
