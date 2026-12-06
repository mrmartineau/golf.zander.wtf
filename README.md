# golf.zander.wtf

Short Game: a 3D pitch-and-putt game (Solid + Three.js) on the real greens of
27 top courses: the 2026 majors (Augusta National, Aronimink, Shinnecock Hills,
Royal Birkdale), 17 more in the US, from Pebble Beach to Pacific Dunes, and 6
more in England, from Royal St George's to Ganton.
Each hole starts 10–20 m off the green: pitch it on, with random backspin, then
putt out. A daily game: the same course and pins for everyone each day, with
past days to play again. A daily player picks a username; a link or QR code
signs them in on another device. Each day has its own board: the first round
finished on the day counts. Free play on any course.

Formerly Putting Greens on lab.zander.wtf.

## Data

- The course list is `scripts/putting-greens/courses.json`: id, name,
  country, OSM element, stimp, LiDAR source and tags. Add a course there.
  When the OSM area holds more than 1 course, `holes: { tag, match }` keeps
  only the hole lines whose tag matches the regex.
- Green shapes, bunkers, fairways, water, streams and trees come from OpenStreetMap:
  `node scripts/putting-greens/fetch-greens.mjs` writes `greens/<course>.json`
  for every course, and the game's index, `courses.json`. `COURSES=id,id`
  fetches only those courses, and keeps the others as they are.
- Slopes come from 1 m LiDAR (USGS 3DEP for the US courses, the Environment
  Agency for England): `node scripts/putting-greens/fetch-lidar.mjs <course>`
  writes `lidar/<course>.json`, with each hole's coverage. Holes without full
  coverage use generated contours.
- `node scripts/putting-greens/coverage.mjs` lists each course's gaps.
- The daily's course for each day is in `schedule.json`, in cycles. A cycle
  is frozen from the day before its first day, since that day has already
  begun somewhere on Earth.
  `node --experimental-strip-types scripts/putting-greens/schedule.ts` keeps
  the started cycles and draws the rest again from the course index, to 60
  days ahead; `pnpm check` warns when fewer than 14 are left.

## Structure

```
src/
  components/putting-greens/  The game
  components/putting-greens-v1/  The game before v2, frozen (played at /v1)
  layouts/Layout.astro        Shell — ZUI CSS, theme tokens, footer
  pages/index.astro           The game page
  pages/v1.astro              The v1 game page (noindex)
  pages/claim.astro           Signs a device in as a daily player (noindex)
  pages/api/putting-scores.ts Per-course leaderboard API (D1, binding DB)
  pages/api/players*          Daily players: claim a name, sign in, new token
  pages/api/daily*            Daily board: start token, post a round, the board
  lib/players.ts              Tokens and auth for the players API
  lib/daily.ts                Signed start tokens for the daily board
migrations/                   D1 schema for the leaderboards and players
docs/plans/                   Plans for upcoming work
scripts/putting-greens/       Data fetch scripts
```

## Commands

```sh
pnpm dev             # local dev server
pnpm build           # build to dist/
pnpm check           # placement and physics checks (current game only)
pnpm preview         # build and run the Worker locally
pnpm generate-types  # after any change to wrangler.jsonc
```

## Leaderboard database

The `DB` binding is the `golf-zander-wtf` D1 database. Its scores were copied
from `lab-zander-wtf`, the database the game used on the lab site. For local dev:

```sh
pnpm exec wrangler d1 migrations apply golf-zander-wtf --local
```

Apply to production with `--remote` before deploying a change that needs it.

The daily board signs start tokens with the `DAILY_SECRET` Worker secret.
Set it once in production, and in `.dev.vars` (git-ignored) for local dev:

```sh
openssl rand -hex 32 | pnpm exec wrangler secret put DAILY_SECRET
printf 'DAILY_SECRET=%s\n' "$(openssl rand -hex 32)" >> .dev.vars
```

Changing it voids the start tokens of rounds in play.

## Deploy

GitHub Actions (`.github/workflows/deploy.yml`) deploys the `golf-zander-wtf`
Worker on push to `main`, and uploads a preview for each PR. It needs the
`CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` repo secrets.
