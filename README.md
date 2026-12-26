# Quantum Galaxy

Booking website, member area, tournament arena and staff desk for Quantum Galaxy, a private PS5 and VR gaming room in Changanassery.

## Project layout

| Folder | What it is |
| --- | --- |
| `web/` | The website: a Next.js (App Router) app with Tailwind CSS. It serves every page and forwards `/api/*` requests to the backend. |
| `backend/` | The booking API: Express with PostgreSQL (Supabase in production). It owns accounts, bookings, loyalty, tournaments and the WhatsApp outbox. |
| `scripts/run.mjs` | Starts the backend and the website together. |

### Pages

- `/` Home (`web/src/components/home`): one evening at the room, from four in the afternoon to midnight, read top to bottom. As you scroll, the sky behind the page goes from dusk (deep blue, with a warm glow low down and behind the room) through a violet dusk and the blue hour to night, and the header's colours and the browser's own bar follow it. One cloud of points behind the page (`web/src/components/evening`) becomes each section's picture in turn, and each section gives your hands one thing to do with it. It is laid out for phones first: the picture fills the top of the screen and the words and buttons sit within reach of a thumb. On wide screens a rail on the right edge marks the six chapters by the hour they stand for; hovering a mark names it, and clicking goes there.
  1. **Hero**: "Tonight is yours." The sun, low over the water: a disc of points set like a sunflower's seeds, pale gold at the top and ember at the water's edge, with its light broken into strokes on the water below. On a wide screen the three words stand either side of that light, and it leads down to "Book tonight"; on a phone they take two lines under it. Beside the button, one line books tonight's next free hour. On the first visit of a session the points gather into the sun; a touch or a scroll hurries it. A tap sends a ring through the points and they part round a mouse pointer. Scrolling sets the sun: each point that touches the water leaves for its place in the room, so by the time the sun is down the room stands there and its screen comes on. The hero is half a screen taller than the window to give the sunset room. Where the sun sits is a box in the page (`data-anchor="sun"`, `.hero-sun` in `globals.css`), and the scene draws it there; the water's edge is `SUN_LINE` in `evening/shapes.ts`. Without WebGL the box shows a CSS sun, and under reduced motion the sun gives way to the room in one step.
  2. **The room** (`#room`): a look round the room from inside it. The section is tall, and its stage stays put while you scroll. It starts standing behind the sofa, the room whole, then sits on the middle seat facing the screen wall, and stands at the front of the rug to turn once round to the right: the VR corner, the seats, the drinks, and down at the four controllers. It rests at each stop, and a scroll that stops between two glides on to the nearer one, but never while a finger is down; a fast flick can't spin the room. The part of the room you are at lights up. A pane under the view (beside it on wide screens) says where you are and what is there, and shows the real photo, which develops with a blue scan line passing down it. At the first stop a light marks each part in view, and a part outside a phone's narrow view gets a marker at that edge of the screen instead; tapping either goes straight there. A drag looks round, the view following the finger and then turning back, and so does tilting a phone; an iPhone asks first, from a "Tilt to look round" button in the first pane (`home/use-tilt.ts`). Past the last stop the eyes come up to the screen and the camera goes up close to it as the games arrive, the room's points pouring into the first game's sign.
  3. **Games** (`#games`): the library as a deck of cards. Throw the front card aside or flick it for the next game, drag the other way to pull the last one back, or use the arrows, the dots or the arrow keys. Each card is a poster: a picture of what the game is about (a ball under floodlights, a car coming out of the rain, taped ring ropes) with the title across it in the site's own typeface (`home/game-title.tsx`), never a game's logo, characters or art. `web/scripts/render-games.mjs` draws them into `web/src/assets/games`, each with a mask that catches the light as the card leans toward the mouse, a finger or the phone's tilt (`home/game-art.tsx`). A real poster the lounge may use can take a card's place: see [Game posters](#game-posters). They load only as the deck comes near. Round the deck the points stand as a frame of light, which re-forms in the front game's colour from the side the deck moved, and the light in the section follows (`home/signs.ts`). What kind of game each one is and how many can play is in `web/src/lib/data.ts`. Tapping the front card, or "Book for …" under the deck, books the room for that game with its usual player count.
  4. **Plan** (`#book`, with `#pricing` at its top): tonight as a dial of points, its free hours burning amber. The hours round the dial are buttons: tap a free hour to start there, a later one to play until then, and the start again to clear it; the hours you'd take light up on the ring. Taken and past hours are marked and can't be pressed. Players and VR turns are rows of tokens that light up to your choice, and the hours are a − / + stepper. The price, for the whole room, runs up or down to its new figure as the plan changes, with how it adds up underneath, and the button books exactly that plan. On Android each change gives a light tick under the thumb (not under reduced motion). Without WebGL the dial gives way to a row of start times.
  5. **Members** (`#membership`): a level-up. The section is tall, and its stage stays put while you scroll through the four tiers, one step each: the pass changes its material (Rookie polished black with the mark cut in, Gamer forged carbon with an ember seam, Elite a cut sapphire, Galaxy Legend a galaxy in gold dust, all on the page's own near-black; drawn by `web/scripts/render-passes.mjs` and lit by the card's lean in `account/pass-art.tsx`), the discount and the XP the tier takes count up, what else the tier brings is said beside them, and the stars behind brighten. A tier on the rail is a tap away. There is one membership card on the whole site (`account/membership-card.tsx`): here, in the menu on phones, the account drawer, the player hub and the pass pop-up. It is a card you can hold: it leans toward the mouse, follows a finger dragged across it and follows the phone once tilt is allowed, and a sideways flick, a tap or "Turn it over" turns it to its back, which explains XP to a guest and shows a member's check-in code large. It scales as one object, so a small phone shows the same card, smaller. Signed in, the pass carries the member's name, @username, tier, member ID and check-in QR code (from `/api/me/qr`), the member's own tier on the rail reads "You're here", and the others show the pass as a "Preview". Guests see a sample pass and "Create a free account".
  6. **The cup** (`#arena`): the cup that matters most now: the one being played, then the next one with a date, then one that is on without a date. The points become the trophy, and the bracket's lines draw up to it from the seats, lit where a player has taken one (a 2v2 cup has two lights to a seat). A cup of up to 16 seats gets the bracket, other cups show their seats in rows, and a cup of more than 32 reads from the count alone. Beside it: the time left to the start, its digits rolling, ticking only while it is on screen, if the desk has set a date and left the countdown on ("Live now" or the winners once it has started or finished); then the start, format, entry and prize, the seats left, and the way into the Arena. With no cup on, it says the next one is on its way.
  7. **Visit** (`#visit`): the map in a large frame, set to the night, with the address, the hours and the ways to reach the desk. On phones, Directions, Call and WhatsApp are three large buttons under the address.

  The footer is midnight: the points become a galaxy, and the page ends on the name in large type. On the home page on phones it leaves out the hours and contacts that Visit has just shown, and its links sit in two columns.

  On phones, once the hero's "Book tonight" has scrolled away, a bar along the bottom keeps Book one tap away with tonight's next free hour beside it. It steps aside for the footer and for a section's own booking button (marked `data-dock-hide`), and toasts rise above it (`home/book-bar.tsx`).

  The scene is plain three.js (`evening/scene.ts`): one point cloud in one draw call, loaded after the page as its own chunk. The shapes (`evening/shapes.ts`) are built one at a time, handing the browser a turn between them, so the page stays responsive while the scene loads. The room is laid out in metres and scanned into points in sparse rows, like a LiDAR sweep, with its edges drawn firmly so the room's box reads before its contents. It is seen from inside, at eye level: each view is an eye, a direction and a lens (`evening/state.ts`), wider on a phone held upright, and shifted off centre so the view sits in the space the room's pane leaves; there each point is sized by how far away it really is. Through the dusk the points are crisp dots of warm light; after dark they soften into points of light that twinkle. The screen's points can glow screen blue and light the floor and sofa near them, a second shape can blend in for the games' frame of light, and the points spiral up into the trophy. The scroll controller (`evening/evening.tsx`) writes what the scene should show into plain objects in `evening/state.ts`, among them the camera's place on the walk and the phone's tilt, and the scene reads them every frame, so scrolling never re-renders React. The scene in turn places the walk's lights and the dial's hours over its points. The tall sections stay put with CSS `position: sticky`; ScrollTrigger only reads how far through them you are. Phones get fewer points. Without WebGL the page reads the same, just without the points. Under reduced motion the points don't drift or gather, and each shape swaps for the next instead of morphing.
- `/arena` Tournaments: each cup as one moving scene (`web/src/components/arena/stage/`), from the players gathering round the trophy to the draw, the matches and the champion, with its matches, players or teams, hall of fame and rules below. It can be turned, scrubbed and replayed, and results arrive without a reload. Every cup and match has an Instagram story, as a video or a picture, made in the browser. Members enter, choose or accept a partner in a 2v2 cup, check in and withdraw here.
- `/player` Member area. It needs a signed-in account and is hidden from search engines. Pages:
  - `/player` overview
  - `/player/bookings` upcoming sessions, waitlist and history
  - `/player/rewards`
  - `/player/tournaments`
  - `/player/referrals`
  - `/player/settings`
- `/staff` Staff desk. It is a bare tool with its own staff sign-in and none of the customer site's header, footer, drawer or booking flow. Member accounts are refused there. A staff account that opens any customer page is sent straight to the desk. It is hidden from search engines.

Booking opens as a full-screen overlay from any page (`web/src/components/modals/booking-modal.tsx`) with everything on one sheet (`web/src/components/booking/booking-studio.tsx`): players, hours, the day, a start time from the live schedule and any VR turns. The evening adds up beside the choices, with one button to confirm; on phones the total and that button stay in a bar at the bottom. Confirming before choosing a time brings the times into view and says so. Confirming while signed out opens the account dialog, and once the guest has signed in or created an account the booking goes through without a second tap. A taken time can be tapped to join its waitlist. Moving a booking shows only the day and the time.

The account dialog (`web/src/components/modals/auth-dialog.tsx`) opens on "Create account" on a device that has never signed in and on "Sign in" on one that has. Creating an account asks for name, phone, email and password. The handle, avatar and invite code are folded away as optional: a blank handle is made from the name, and a handle that is taken keeps that part open with the button held until it is changed.

The top bar and the profile drawer appear on every page. The drawer lets members edit their profile and shows their membership pass, points and links into the member area. New members see a short guided intro the first time they sign in on a device. It waits until the booking sheet, the ticket, the pass and the drawer are closed, and they can replay it from Settings. On phones the menu opens full screen over the night sky, with the links in large type and Book and the account link within reach of a thumb (`mobile-menu.tsx`). The footer has the opening hours, the links and the contacts, then the name across the full width and "Back to top". A link that leads nowhere shows a clock reading 13:00 pm, "This hour doesn't exist.", with the way home and a link to plan a night (`app/not-found.tsx`).

### Look and motion

- Font: Archivo for the whole customer site, loaded with `next/font` with its width axis. Headlines are set wide and light; text keeps the normal width. The staff desk keeps Geist, restored in `web/src/app/staff/layout.tsx`.
- Colours and type utilities (`text-hero`, `text-title`, `text-lead` and others) are in `web/src/app/globals.css`. The colours follow the evening. The first three sections (`.tone-dusk`) sit on a deep blue dusk (#0e1430 in the hero, #0c1124 in the room, #0b0c1a by the games) with starlight #edf0f5 text (muted #b9c1d1, quieter #9ea7ba), and after dark the page is night #06080f. Two lights carry meaning: lamp amber #ffb054 marks booking actions (`btn-lamp`), free hours, the cup and earned perks, and screen blue #6f9cff marks information and links. A chosen option is a white pill. Fixed parts such as the header take the tone of the section under them (`.follow-tone`, set through `html[data-tone]`). The staff desk keeps its own palette through the `:root:has(.desk)` block in the same file.
- Phones first: custom variants in `globals.css` shape the layout. `tall:` is a screen taller than it is wide (width under 85% of height): a phone held upright or a tablet in portrait; the scene makes the same test. `short:` is a tall screen under 760 px high, which is most phones with the browser's bars showing. `wide:` is every other screen, where the tall sections put their words beside the picture. Buttons press in slightly under a finger (`press`, `btn-lamp`, `btn-outline`).
- Surfaces, in the same file: `panel` (dark metal with a hairline edge) for the member area, the Arena and the booking summary, `plate` (near black, with a metal edge that catches the light) for the booking planner, `metal-edge` for that edge on a panel with its own ground, and `sky-pane` (in the sky's own colour) behind text that sits over the points: solid on phones, where a blur over the moving points costs too much, and frosted on wide screens with a mouse. The header has no bar of its own. Once the page has moved, a veil of the page's colour with a soft blur fades in behind it. Its logo and last button sit on the same edges as the content. On the home page it slides away while you scroll down and comes back as soon as you scroll up.
- Drawn materials: the membership passes, the game cards and the fine grain over the sky are pictures made by the scripts in `web/scripts` (`render-passes.mjs`, `render-games.mjs`, `render-grain.mjs`, sharing `materials.mjs`). Run one from `web/` with `node scripts/render-games.mjs`, adding a game's slug to redraw only that card.
- Scrolling on the customer site is smoothed by Lenis (`web/src/components/smooth-scroll.tsx`), driven by the GSAP ticker so ScrollTrigger stays in step. It stops while a dialog has the page locked, dialogs and nested lists scroll natively, and in-page links (`SmoothLink`) glide to their section. Arriving from another page on a link such as `/#pricing`, `HashLanding` lands on the section once the page has its full height. Smooth scrolling is off for reduced motion.
- Moving between the home page, the Arena and the member area, the new page opens as a circle from the point you clicked (from the chosen link when you use the keyboard), with a ring of light at its edge (`web/src/app/(site)/template.tsx`). Moving between member pages keeps still, and so does everything under reduced motion.
- Animation uses GSAP with `@gsap/react` (ScrollTrigger and SplitText), registered in `web/src/lib/gsap.ts`. Section headlines rise line by line out of a mask and open to their full width (`useLineReveal` in `web/src/components/motion/reveal.tsx`); each one is split into lines a screen before it arrives rather than all at once while the page opens. The hero's own entrance is CSS (`rise-in`), and it starts at 1% opacity rather than 0, because browsers skip text painted at opacity 0 when they time the page's largest paint. Everything runs inside `useGSAP`, so it is cleaned up when a component unmounts. Decorative layers never take a click. Every animated component checks `prefers-reduced-motion`, and pointer effects only run on devices with a mouse.
- Keeping scrolling smooth on phones: a rule with `:has()` names the element it styles. Tailwind's `group-has-*` and `peer-has-*`, and any selector that ends in a bare `*` after `:has()` (print rules count too), make Chromium restyle the whole page each time a `:has()` rule is checked, which a changing clock or counter does many times a second. For the same reason, a value written on `<html>` restyles every element: only `--sky` is written there, in whole channels so it changes rarely, while the glow's colours are written on the horizon element that uses them.
- Times use the 12-hour clock on the customer site, the staff desk and the WhatsApp messages to members: "4 pm", "3:30 pm", and "midnight" for the end of a session that runs to 00:00. The site and desk use `formatTime12`, `formatTimeRange12` and `formatStampLabel12` in `web/src/lib/format.ts`; the backend messages use `time12` and `endTime12` in `backend/db.js`. Only the wording changes: the API, the database and the booking code keep "HH:MM" 24-hour times. The desk picks a walk-in start from a list of the opening hours, which still sends "HH:MM".
- Photos: the room's five photos are in `web/src/assets/room`, crops of the originals in `Pics/` in their own colours, with location data and colour profiles removed. Import new photos from that folder so Next.js makes their blurred placeholder. The drinks photo is shaken, so it is shown small until a sharper one replaces it (`small` on its stop in `home/room.tsx`).

## Run locally

Requirements: Node.js 22.13 or later. From the project root, install once:

```powershell
npm run install:all
```

Set `DATABASE_URL` to a development database (see [Database](#database)), then start both servers:

```powershell
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The backend runs on port 4000 in watch mode; leave the terminal open while you use the site.

For a production-style run:

```powershell
npm run build
npm start
```

The website reaches the backend through the `BACKEND_URL` setting, which defaults to `http://127.0.0.1:4000`. Next.js fixes this address when the site is **built**, so set `BACKEND_URL` before `npm run build` if the backend lives elsewhere. Setting it only at `npm start` has no effect.

Only one backend should listen on port 4000. If another copy of the project is running there too, requests can go to either backend and land in the wrong database.

If PowerShell reports that `npm` is not recognized, add your Node.js installation folder (commonly `C:\Program Files\nodejs\`) to `PATH`, then open a new terminal.

### Database

The API keeps its data in PostgreSQL: Supabase in production. It reads the connection string from `DATABASE_URL`. On every start it creates any missing tables from `backend/schema.pg.sql`, then adds the two stations, the monthly cups and the rewards if they are missing. It never creates customer accounts.

A database made by an earlier version is brought up to date on the same start: `backend/upgrade.js` adds the columns it lacks and fills them in for the rows already there. Starting again changes nothing more, and a start that is cut short is finished by the next one. To add a column, follow the note at the top of that file.

The backend will not start without `DATABASE_URL`. For a local run, point it at a separate database, never the live one: a second free Supabase project, or any PostgreSQL 15 or later on your computer. Set it in the terminal before `npm run dev`:

```powershell
$env:DATABASE_URL="postgresql://postgres:<password>@<host>:5432/postgres"
```

The API does not read `backend/.env`. That file is only for the backup and migration scripts (see [Deploy](#deploy)), so a local run cannot reach the live database by accident.

Every table has row-level security switched on and no policies, so Supabase's public API keys cannot read or change anything. The API connects as the database owner, which row-level security does not limit. Keep the connection string secret: put it only in Render's dashboard and in `backend/.env` on the laptop, never in the repository.

Before the move to Supabase the API kept everything in `backend/data/lounge.db`, a SQLite file. `npm run migrate` copies such a file into Postgres.

### Staff accounts

Customers create their own accounts from the site. To give staff access to an account you control, register it first. Then open Supabase → SQL Editor and run this, replacing the email:

```sql
update users set role = 'staff' where email = 'staff@example.com';
```

## Game posters

Every game's card has a drawn poster. To use a real one, save it in `web/posters` under the game's short name (`gtavi.jpg`, `fc26.png`; the full list is in `web/posters/README.md`), then run:

```powershell
npm --prefix web run posters
```

It crops the picture to the card and puts it in the deck. Take the file out and run it again to go back to the drawn one. Official box art and fan edits belong to the publishers and the artists, so only add pictures the lounge has permission to use.

## Tests

The tournament rules, the desk's revenue, the member discounts and free hours, and the database upgrade have tests. They need a PostgreSQL server on this computer, where each test file makes a database of its own and drops it afterwards. They refuse any other host, so they can't touch the live data. Name the server if it isn't `postgres://postgres@127.0.0.1:5499/postgres`:

```powershell
$env:TEST_DATABASE_URL="postgres://postgres:<password>@127.0.0.1:5432/postgres"
npm --prefix backend test
```

## Deploy

The live site runs on three free plans:

- **Cloudflare** serves the website as static files. A small Worker (`web/cloudflare/worker.js`) forwards `/api/*` to the API.
- **Render** runs the API (`backend/`).
- **Supabase** holds the PostgreSQL database.

### Supabase

1. Create a project in the **Singapore** region, next to the Render server, and keep the database password.
2. Open **Connect**, choose **Session pooler**, and copy the URI. Replace `[YOUR-PASSWORD]` with the database password. This is the `DATABASE_URL`.

The tables are created by the API on its first start; there is no SQL to run.

### Render

Create a **Web Service** from this repository:

| Setting | Value |
| --- | --- |
| Branch | `main` |
| Region | Singapore |
| Root Directory | `backend` |
| Build Command | `npm ci` |
| Start Command | `npm start` |
| Instance type | Free |
| Health Check Path | `/api/health` |

Environment variables:

- `DATABASE_URL`: the Supabase session pooler URI.
- `FRONTEND_URL`: the site's address, for example `https://quantum.<account>.workers.dev`. Old links such as `/player.html` redirect there.
- `NODE_VERSION`: `24`.
- Optional: `WHATSAPP_TOKEN` and `WHATSAPP_PHONE_NUMBER_ID` (see [WhatsApp messages](#whatsapp-messages)).
- Optional: `DATABASE_CA_CERT`, the certificate from Supabase → Database settings → SSL. With it the API also checks the database's certificate; without it the connection is still encrypted.

Render starts the new version before it stops the old one, so during a deploy two servers briefly share the database. Bookings are still safe: each booking takes a database lock, so one hour can't be sold twice. The new server also waits for its turn to set up the database, so it never trips over the old one or a running migration.

### Cloudflare

In `web/`, `npm run build:static` writes the site to `out/`, and `npx wrangler deploy` publishes it with the Worker. In the Worker's settings, set `API_ORIGIN` to the Render address, such as `https://<service>.onrender.com`, with no `/api` and no slash at the end.

The cron trigger in `web/wrangler.jsonc` calls the API's health check every 10 minutes from 7:30 am to 12:20 am India time. That keeps the Render server awake in booking hours and keeps the Supabase project in use.

### Moving the laptop's data (once)

1. Stop the site on the laptop, so no booking arrives during the copy.
2. Put the connection string in `backend/.env`:
   ```
   DATABASE_URL=postgresql://postgres.<project>:<password>@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres
   ```
   The file is ignored by git; never commit it.
3. From `backend`, run `npm run migrate`. It copies `backend/data/lounge.db` into Supabase in one transaction, checks every table row by row, and prints the counts. It refuses to run if Supabase already has accounts or bookings, and it never changes `lounge.db`. A file from an older version, such as an old backup, is brought up to date as it is copied.
4. Set `API_ORIGIN` on the Cloudflare Worker and check the site.

Keep `lounge.db` as it is; it is the fallback.

### Backups

Supabase's free plan keeps no backups. Once a week, from `backend` on the laptop (with `backend/.env` in place), run:

```powershell
npm run backup
```

It writes a dated copy of the whole database to `backend/data/backups/`, in the same SQLite format as the old `lounge.db`. To restore one, create an empty Supabase project, put its connection string in `backend/.env`, and run `npm run migrate -- data/backups/<file>.db`.

### Free-plan limits

- **Render** stops the server after 15 minutes without requests. Overnight, the first visitor waits up to a minute while it starts. The keep-awake calls use about 530 of the 750 free hours a month, so a second free Render service would run short.
- **Supabase** allows 500 MB, far more than the lounge uses. A project with no activity for 7 days is paused; the health checks prevent that, and a paused project is restored from the dashboard.

## How the lounge works

- **One room, one group.** The venue is one private room with a PlayStation 5 and a VR headset. Every booking takes the whole room for a PS5 session; VR is added to that session in turns, never booked on its own. A full slot offers a "Notify me" waitlist entry. When a booking is cancelled, every member waiting for that date gets a WhatsApp offer, and the offer is held for two hours.
- **Booking.** Members choose players and length, add up to four VR turns if they want them, then a date and a free start time. Successful bookings show a printable ticket with a booking-reference QR, a calendar file and directions. Members can move or cancel upcoming sessions from their bookings page. The home page also lists tonight's free one-hour start times without signing in. An hour can be booked until 15 minutes after it starts: at 5:15 the 5 pm start goes and 6 pm is the first on offer. Open pages change over by themselves, and the API refuses a late one (`START_GRACE_MINUTES` in `backend/db.js` and `web/src/lib/data.ts`). The desk's walk-in form can still book the hour that is on.
- **Passwords.** Members can change theirs in Settings, which signs their other devices out. For a forgotten one there is no email: "Forgot password?" in the sign-in window opens WhatsApp with a message to the lounge. The desk finds the member under "Look up a pass", presses **Reset password** and sends the link it gets to the number on the account. The link opens `/reset`, where the member chooses a new password and is signed in. It works once, for an hour, and only the newest one works. Its token sits after the `#`, so it reaches no server log, and the database keeps only a hash (`backend/passwords.js`). Staff passwords can't be reset this way.
- **Too many tries.** Ten wrong passwords for one account within 15 minutes make that account wait; everyone else can still sign in, and the right password or a reset clears the count. New accounts share one limit of 200 in 15 minutes. The counts live in memory (`backend/limits.js`), so a restart clears them.
- **Privacy and house rules** are `/privacy` and `/rules`, linked at the foot of every page and under "Create account". The privacy page says what is stored, who sees it and which companies keep it, so change it (and its date) with anything that changes that. There is no button to delete an account: a member asks on WhatsApp, and it is done in the database.
- **Phone numbers** are kept as they were typed. `90000 00000`, `+91 90000 00000` and `090000 00000` count as one number for signing in, signing up, the desk's look-up and WhatsApp (`backend/phone.js`).
- **Discounts.** Membership tiers take 5% (Gamer, from 200 XP), 10% (Elite, from 500 XP) or 15% (Galaxy Legend, from 1,500 XP) off every booking. On top of that a booking can use one coupon: a reward voucher, a referral coupon or a staff promo code. The booking page shows what comes off, and the price there is the price to pay at the desk. None of this applies to tournaments.
- **Free hours.** They need the room to be open right after the paid hours, before closing.
  - *Elite:* book 4 hours and the 5th is free. If the room is taken after the 4th, the booking stays 4 hours.
  - *Galaxy Legend:* 1 hour free for every 3 booked, on the same terms, and 1 hour a month taken off a booking for any number of players.
  - Free hours earn XP and points like any other hour played. Moving a booking works them out again for the new time; the price stays.
- **Loyalty.** Each completed booking earns 10 lifetime XP and 10 spendable points per hour of the session. VR turns happen inside the session, so they add no XP or points. Every fifth completed booking adds 50 XP and 50 points. XP sets the membership tier; spending points never reduces XP. Points buy rewards, which become coded vouchers. One worth money or time is chosen while booking, or put on today's booking by the desk; it is held while the booking stands, used up when the desk confirms payment, and comes back if the booking is cancelled. Staff mark any other kind as used. Vouchers expire after 90 days, and each reward can be claimed once per member. The launch reward is a ₹50 suite credit for 100 points.
- **Referrals.** Each member has a referral code. A referral counts once the friend completes their first session. At 6 counted referrals the referrer earns a ₹150 coupon, and at 12 a ₹300 coupon.
- **Tournaments.** Single-elimination cups for 2 to 8 entries. Mortal Kombat 1 is one against one; EA FC 26 and WWE 2K26 are two against two, and an entry is a team.
  - *Teams.* A member names a partner by username, who accepts in the Arena, or enters alone and is paired with the next member who does the same. The desk can add a partner too. A team needs both players before the desk can approve it.
  - *Winners and Instagram.* A finished cup stays at the top of the desk for a day, with who came first, second and third. **Share the winner** opens the cup's pictures and videos: the champion, the bracket and the final, each for a story (1080 × 1920) or a post (1080 × 1350). A cup that is still on has the same, with what there is to tell so far. Staff accounts are kept out of the customer site, so **See the cup** shows them the Arena's view on the desk, a switched-off cup included (`web/src/components/staff/cup-show.tsx`).
  - *Practice cup.* On the desk's Tournaments tab: a cup with made-up players, to step through a whole tournament as customers would see it. Nothing in it is saved, and the desk's own bracket controls are not part of it.
  - *On, off and dates.* A cup shows on the site only while the desk has it switched on. It can have a start date, with or without a countdown, or no date at all. A date that passes without a bracket closes entries, and the cup leaves the site a day later.
  - *The room.* A cup that is on and has a date keeps the room for 3 hours from its start, whatever its size, so nobody can book into it (`CUP_HOLD_MINUTES` in `backend/db.js`). One that runs late keeps the room until it is done, and a finished one gives it back at once. The booking page marks those times "Cup". A date can't be set where a member or another cup already has the room; the desk is told who has it. When a cup moves away, members waiting for that evening are offered the room.
  - *Links.* A shared link to a cup (`/arena?cup=<id>`) shows the cup's own title, facts and picture in WhatsApp and other apps. The Worker writes them (`web/cloudflare/cup-card.js`), with the pictures in `web/public/images/og/`.
  - *Check-in* opens on the day and closes 15 minutes before the start; the desk can check anyone in at any time. A cup without a date is checked in at the desk.
  - *The draw* is random, free passes included, and starts as a draft that only the desk sees. The desk can shuffle it, swap any two entries, set the times or go back to the entries, then press **Show on the site**. Until the first match starts it can still swap entries, or take the bracket off the site again. Once a match has started, the pairings stay.
  - *The clock.* Matches are queued one at a time on the one PlayStation, 20 minutes each. The desk can set when the next one starts, move a single match (later ones move back if they need to), or press **Running late** to put every match left back by 10 minutes.
  - *Third place.* A cup with two semi-finals can have a match for third place, played before the final. The Arena lists it with the other matches; the bracket on the stage stays the road to the final.
  - *Results.* The desk names the winner, and that is enough. A score is optional; with one, the higher score wins. Where there is no score the Arena shows a tick and "Won". An absent side gives its opponent a walkover, or its place to the first on the waitlist before it has played. A result can be undone until the winner has played on.
  - *Points.* Taking part earns 25 XP and 25 points, given when the cup finishes, to those who turned up. The winners join the hall of fame.
- **Staff desk.** Staff can:
  - see today's sessions, check guests in, confirm payment (this ends the session, adds it to revenue and awards points) and cancel bookings. Revenue counts confirmed payments only; what is still due shows beside it
  - create walk-in accounts, which return a temporary password
  - look up members by phone, email, handle, ID or booking reference, send a link to choose a new password, take a member's voucher off today's booking, and award documented bonus XP and points
  - manage rewards, promo codes, announcements, café stock, stations and the WhatsApp outbox
  - create cups, switch them on and off, set a start date and the countdown, approve entries, complete teams, arrange the bracket, run the clock and record results
  - download an `.xlsx` export
- **Export.** The workbook has user, booking, loyalty-ledger, voucher and reward sheets. Password hashes and session tokens are excluded, but it contains customers' personal data, so store it securely.

## Prices and booking rules

| Service | Price | Booking length |
| --- | ---: | --- |
| PS5, 1 player | ₹200/hour | 1–8 hours |
| PS5, 2 players | ₹300/hour | 1–8 hours |
| PS5, 3 players | ₹360/hour | 1–8 hours |
| PS5, 4 players | ₹400/hour | 1–8 hours |
| VR add-on | ₹80 per turn | 15-minute turns, 0–4 per PS5 booking |

The price of a booking is the PS5 rate for the group times the hours, plus ₹80 for each VR turn. For example, three players for two hours with two VR turns pay ₹720 + ₹160 = ₹880. VR turns are played during the session, so they must fit inside it, and they do not change the start or end time. Older VR-only bookings still show and can be moved or cancelled, but new VR-only bookings and waitlist entries are refused. Member discounts apply to the whole amount, VR included.

Sessions run 16:00 to midnight and can be booked up to 180 days ahead. The café is open 15:30 to midnight. Payment is taken at the lounge, not online. Contact the lounge on WhatsApp or by phone at +91 90370 04160, or on Instagram at `@quantumgalaxy.in`.

## WhatsApp messages

The server writes messages for the full booking lifecycle:
- booking confirmation
- a 3-hour reminder
- check-in
- payment and points
- cancellation
- waitlist offers
- referral milestones
- a post-session review request

Each message is created at most once per booking and lands in the staff outbox, where staff can open it in WhatsApp and mark it sent. To have the server send them automatically through the WhatsApp Cloud API, set these before starting the backend:

```powershell
$env:WHATSAPP_TOKEN="<WhatsApp Cloud API access token>"
$env:WHATSAPP_PHONE_NUMBER_ID="<phone number ID>"
```

`GET /api/health` reports `whatsapp_delivery: live` when both are set, or `outbox` when they are not.

## API overview

All routes live under `/api` on the backend.

- **Public:**
  - `GET /health`, `/stations`, `/availability`, `/open-tonight`, `/username-available`, `/tournaments`, `/tournaments/:id`
  - `POST /auth/register`, `/auth/login`, `/auth/logout`
- **Members:**
  - `GET /me`, `/me/bookings`, `/me/waitlist`, `/me/ledger`, `/me/referrals`, `/me/tournaments`, `/me/qr`, `/me/bookings/:id/qr`
  - `POST /me/profile`, `/me/referrals/apply`, `/bookings`, `/bookings/:id/cancel`, `/bookings/:id/reschedule`, `/waitlist`, `/waitlist/:id/cancel`, `/promo-codes/validate`, `/coupons/validate`, `/rewards/redeem`, `/tournaments/:id/join`, `/tournaments/:id/withdraw`, `/tournaments/:id/check-in`, `/tournaments/:id/partner`, `/tournaments/:id/invitations/:registrationId`
- **Staff:** everything under `/admin`:
  - overview
  - walk-ins
  - scan and lookup
  - booking, station, peripheral and café updates
  - rewards, promo codes, promotions and vouchers
  - bonus awards
  - tournaments, brackets and matches
  - notifications
  - `GET /admin/export.xlsx`
