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
  const picture = sharp(path.join(FROM, file)).rotate();
  const { width = 0, height = 0 } = await picture.metadata();
  if (Math.min(width, height) < 600) console.log(`${file}: only ${width}×${height}, so it will look soft. Aim for 900×1200 or more.`);
  // The cards are 3:4; most posters are a little taller, and lose it top and bottom.
  await picture.resize(900, 1200, { fit: "cover" }).webp({ quality: 82, effort: 6 }).toFile(path.join(TO, `${slug}.webp`));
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
