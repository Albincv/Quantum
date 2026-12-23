// Puts real posters on the game cards. Save each one in web/posters/ under its
// game's short name (gtavi.jpg, fc26.png), then run `npm run posters`. A game
// without one keeps its drawn card (render-games.mjs), and taking a file out
// and running this again brings that card back.
//
// Only use pictures the lounge may show: a publisher's press kit used as its
// terms allow, art that was bought, or a fan artist's with their permission.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const WEB = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const FROM = path.join(WEB, "posters");
const TO = path.join(WEB, "src/assets/games/posters");
const LIST = path.join(WEB, "src/components/home/posters.ts");
const PICTURE = /\.(jpe?g|png|webp|avif)$/i;
const W = 900;
const H = 1200;

/** The cards are 3:4 and most posters are taller, so they lose some of their
 *  height (or width). This is how much of what goes comes off the top (or the
 *  left), 0 to 1, where half and half would cut a logo or a head. */
const CROP = { fc26: 0.2, gtav: 0.1, sonicfrontiers: 0.15, spiderman2: 0.24, wwe2k26: 0.3 };
/** Posters that have something at every edge: shown whole, with the sides of
 *  the card carried on from the poster's own edges, out of focus. */
const WHOLE = new Set(["gtavi"]);

async function cropped(file, at) {
  const { data, info } = await sharp(file).rotate().resize(W, H, { fit: "outside" }).toBuffer({ resolveWithObject: true });
  const left = Math.round((info.width - W) * at);
  const top = Math.round((info.height - H) * at);
  return sharp(data).extract({ left, top, width: W, height: H });
}

async function whole(file) {
  const { data, info } = await sharp(file).rotate().resize({ height: H }).removeAlpha().toBuffer({ resolveWithObject: true });
  const side = Math.ceil((W - info.width) / 2);
  // Only a sliver of the poster itself is softened, so a credit at its edge stays.
  const soft = 5 / info.width;
  const fade = Buffer.from(
    `<svg width="${info.width}" height="${H}"><linearGradient id="f"><stop offset="0" stop-opacity="0"/><stop offset="${soft}"/><stop offset="${1 - soft}"/><stop offset="1" stop-opacity="0"/></linearGradient><rect width="100%" height="100%" fill="url(#f)"/></svg>`,
  );
  const front = await sharp(data).ensureAlpha().composite([{ input: fade, blend: "dest-in" }]).png().toBuffer();
  const wide = await sharp(data).extend({ left: side, right: side, extendWith: "mirror" }).toBuffer();
  const behind = await sharp(wide).resize(W, H).blur(9).toBuffer();
  return sharp(behind).composite([{ input: front }]);
}

const slugs = [...fs.readFileSync(path.join(WEB, "src/lib/data.ts"), "utf8").matchAll(/slug: "([a-z0-9]+)"/g)].map((m) => m[1]);
const files = fs.existsSync(FROM) ? fs.readdirSync(FROM).filter((f) => PICTURE.test(f)) : [];

fs.mkdirSync(TO, { recursive: true });
for (const old of fs.readdirSync(TO)) if (old.endsWith(".webp")) fs.rmSync(path.join(TO, old));

const done = [];
for (const file of files) {
  const slug = file.replace(PICTURE, "").toLowerCase();
  if (!slugs.includes(slug)) {
    console.log(`${file}: not a game's short name. Use one of: ${slugs.join(", ")}`);
    continue;
  }
  const from = path.join(FROM, file);
  const { width = 0, height = 0 } = await sharp(from).metadata();
  if (Math.min(width, height) < 600) console.log(`${file}: only ${width}×${height}, so it will look soft. Aim for 900×1200 or more.`);
  const picture = WHOLE.has(slug) ? await whole(from) : await cropped(from, CROP[slug] ?? 0.5);
  await picture.webp({ quality: 82, effort: 6 }).toFile(path.join(TO, `${slug}.webp`));
  done.push(slug);
}

fs.writeFileSync(
  LIST,
  `// Written by scripts/add-posters.mjs (npm run posters); don't edit by hand.
${done.map((slug) => `import ${slug} from "@/assets/games/posters/${slug}.webp";\n`).join("")}
/** The games that have a real poster, by slug. */
export const POSTERS: Record<string, string> = {${done.length ? `\n${done.map((slug) => `  ${slug}: ${slug}.src,`).join("\n")}\n` : ""}};
`,
);
console.log(done.length ? `On the cards: ${done.join(", ")}` : "No posters in web/posters, so every card is the drawn one.");
