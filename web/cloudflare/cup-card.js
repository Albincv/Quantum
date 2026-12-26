// What WhatsApp, Instagram and the rest show for a link to a cup
// (/arena?cup=<id>). They read the page's head and never run its scripts, so
// they would only ever see what every cup has in common; worker.js puts the
// cup's own title, facts and picture there for them.

/** The programs that fetch a page to make a preview of it, or to index it. */
const READER = /bot\b|crawler|spider|facebookexternalhit|facebot|whatsapp|telegram|slack|discord|skype|embedly|preview|snapchat|pinterest/i;

/** @param {Request} request */
export function cupAsked(request) {
  const url = new URL(request.url);
  if (url.pathname !== "/arena" || !READER.test(request.headers.get("user-agent") || "")) return null;
  const id = url.searchParams.get("cup") || "";
  return /^[\w-]{1,60}$/.test(id) ? id : null;
}

const PICTURES = [
  [/\bfc\b|fifa|football/i, "fc26"],
  [/mortal|\bmk/i, "mk1"],
  [/wwe|wrestl/i, "wwe2k26"],
];

const rupees = (value) => `₹${Number(value).toLocaleString("en-IN")}`;

/** "2027-01-10 18:00" → "Sun 10 Jan at 6 pm", as the site writes it. */
function when(stamp) {
  const [date, time] = String(stamp).split(" ");
  const day = new Date(`${date}T12:00:00Z`);
  if (!time || Number.isNaN(day.getTime())) return "";
  const name = (options) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...options }).format(day);
  const [hour, minute] = time.split(":").map(Number);
  const clock = `${hour % 12 || 12}${minute ? `:${String(minute).padStart(2, "0")}` : ""} ${hour < 12 ? "am" : "pm"}`;
  return `${name({ weekday: "short" })} ${day.getUTCDate()} ${name({ month: "short" })} at ${clock}`;
}

/** A cup, as the API's /tournaments/:id gives it, in the words and the picture of its preview. */
export function cupCard(cup) {
  const teams = cup.team_size === 2;
  const start = cup.starts_at ? when(cup.starts_at) : "";
  const champion = cup.champion ? [cup.champion.username, cup.champion.partner?.username].filter(Boolean).join(" & ") : "";
  let text;
  if (cup.status === "Completed") {
    text = `${champion ? `Won by ${champion}. ` : ""}See how the whole bracket went.`;
  } else if (cup.status === "Live") {
    text = "Being played now. Follow every match as it happens.";
  } else if (cup.bracket?.rounds?.length) {
    text = `The bracket is drawn. ${start ? `It starts ${start}. ` : ""}See who meets whom.`;
  } else {
    text = [
      `${teams ? "2v2" : "1v1"} on the PS5, ${start || "date to follow"}.`,
      `Prize: ${cup.prize}.`,
      cup.entry_fee > 0 ? `Entry: ${rupees(cup.entry_fee)}${teams ? " a player" : ""}.` : "Free to enter.",
      // No count of places: chats keep a preview for days, and it would be wrong by then.
      cup.registration_open ? "Entries are open." : "Entries are closed.",
    ].join(" ");
  }
  const picture = PICTURES.find(([game]) => game.test(cup.game))?.[1];
  return {
    title: `${cup.title} · Quantum Galaxy`,
    text,
    picture: `/images/og/${picture ? `cup-${picture}` : "arena"}.jpg`,
    alt: `${cup.title}: the trophy at the top of its bracket`,
  };
}

/**
 * Puts a cup's card in the Arena page's head.
 * @param {Response} page
 * @param {ReturnType<typeof cupCard>} card
 * @param {URL} url
 */
export function withCard(page, card, url) {
  const picture = new URL(card.picture, url.origin).href;
  const set = (value) => ({ element: (tag) => void tag.setAttribute("content", value) });
  return new HTMLRewriter()
    .on("head > title", { element: (tag) => void tag.setInnerContent(card.title) })
    .on('meta[name="description"], meta[property="og:description"], meta[name="twitter:description"]', set(card.text))
    .on('meta[property="og:title"], meta[name="twitter:title"]', set(card.title))
    .on('meta[property="og:image"], meta[name="twitter:image"]', set(picture))
    .on('meta[property="og:image:alt"], meta[name="twitter:image:alt"]', set(card.alt))
    .on('meta[property="og:url"]', set(`${url.origin}/arena?cup=${url.searchParams.get("cup")}`))
    .transform(page);
}
