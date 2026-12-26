// The site's public address, used in the sitemap, link previews and calendar files.
// Change it here if the site gets a domain of its own.
export const SITE_URL = "https://quantum.albincv2006.workers.dev";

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
/** An hour can still be booked for this long after it starts: from a quarter
 *  past, the next one is the first on offer. The API holds to the same rule. */
export const START_GRACE_MINUTES = 15;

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
  /** How it is played on the room's one PS5, as its card says it. */
  play: string;
  /** The most who can play at the same time. */
  maxPlayers: 1 | 2 | 4;
  /** How many the booking starts with. */
  recommendedPlayers: number;
};

export const GAMES: Game[] = [
  { slug: "fc26", title: "EA Sports FC 26", genre: "Football", play: "1–4 players", maxPlayers: 4, recommendedPlayers: 2 },
  { slug: "mk1", title: "Mortal Kombat 1", genre: "Fighting", play: "1v1, 2 players", maxPlayers: 2, recommendedPlayers: 2 },
  { slug: "wwe2k26", title: "WWE 2K26", genre: "Wrestling", play: "1–4 players", maxPlayers: 4, recommendedPlayers: 4 },
  { slug: "gt7", title: "Gran Turismo 7", genre: "Racing", play: "1–4 players", maxPlayers: 4, recommendedPlayers: 2 },
  { slug: "ufc5", title: "UFC 5", genre: "Fighting", play: "1v1, 2 players", maxPlayers: 2, recommendedPlayers: 2 },
  { slug: "gtav", title: "GTA V", genre: "Open world", play: "1 player", maxPlayers: 1, recommendedPlayers: 1 },
  { slug: "gtavi", title: "GTA VI", genre: "Open world", play: "1 player", maxPlayers: 1, recommendedPlayers: 1 },
  { slug: "spiderman2", title: "Marvel's Spider-Man 2", genre: "Action", play: "1 player", maxPlayers: 1, recommendedPlayers: 1 },
  { slug: "sonicfrontiers", title: "Sonic Frontiers", genre: "Platform", play: "1 player", maxPlayers: 1, recommendedPlayers: 1 },
  { slug: "motorfest", title: "The Crew Motorfest", genre: "Racing", play: "1 player", maxPlayers: 1, recommendedPlayers: 1 },
];

/** Public tier table for the home page; mirrors TIERS in backend/db.js. Discounts
 *  are whole percents, and `perk` is what the tier gives beyond them. */
export const TIERS = [
  { name: "Rookie", xp: 0, discount: 0, perk: "Points from your first hour turn into coupons." },
  { name: "Gamer", xp: 200, discount: 5, perk: "Coupons from your points come off on top." },
  { name: "Elite", xp: 500, discount: 10, perk: "Book 4 hours and play a 5th free, if the room is open." },
  {
    name: "Galaxy Legend",
    xp: 1500,
    discount: 15,
    perk: "A free hour every month, and one more for every 3 you book, if the room is open.",
  },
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

/** The cup's rules, for the cup being shown: its format, its game and its fee. */
export function cupRules(cup: { team_size: number; game: string; entry_fee: number; starts_at: string | null; match_minutes: number; third_place?: object | null }) {
  const teams = cup.team_size === 2;
  const football = /\bfc\s*26\b/i.test(cup.game);
  const fee = cup.entry_fee > 0;
  // The entry is the same for everyone (backend/tournaments.js).
  const samePrice = fee ? " Member discounts and coupons are for bookings, not cups." : "";
  return [
    {
      q: "How do I enter?",
      a: teams
        ? `Sign in and enter with a partner's username, or ask to be paired with someone. ${fee ? `Each player pays the ₹${cup.entry_fee} entry at check-in.` : "Entry is free."}${samePrice}`
        : `Sign in and claim a seat on this page, or message the desk. ${fee ? `The ₹${cup.entry_fee} entry is paid at check-in.` : "Entry is free."}${samePrice}`,
    },
    ...(teams
      ? [
          {
            q: "How do teams work?",
            a: "Every match is two against two. Your partner accepts your invitation here in the Arena, the desk confirms the team, and you both check in.",
          },
        ]
      : []),
    {
      q: "What if I'm late?",
      a: `${cup.starts_at ? "Check-in closes 15 minutes before the start. " : ""}Unclaimed seats go to the first ${teams ? "team" : "player"} on the waitlist.`,
    },
    ...(football
      ? [
          {
            q: "Which clubs are allowed?",
            a: "Any club in EA Sports FC 26 with default squads. No edited rosters or custom tactics files.",
          },
        ]
      : []),
    {
      q: "How long is a match?",
      a: `${cup.match_minutes}-minute slots on PS5-01, one match at a time. ${football ? "First to 2 goals, or the higher score when time runs out. Draws go to penalties." : "Every match has a winner, who plays on. Lose once and you're out."}${cup.third_place ? " The two who lose the semi-finals play each other for third place." : ""}`,
    },
    {
      q: "What does the winner get?",
      a: teams
        ? "The prize pool, and both names in the hall of fame for good."
        : "The prize pool, and a permanent spot in the hall of fame.",
    },
  ];
}
