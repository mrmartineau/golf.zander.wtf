# Plan: the daily game

Turn Short Game into a daily: one course, 18 holes, the same pins and start
spots for everyone, and a leaderboard for each day. Separate from the course
work (`courses.md`); this runs fine on the 4 courses we have. Ships with the
courses as v2: see `v2.md` for branches, shared ground and the order of work.

## Rules

- **Day number** like Wordle: Short Game #1 is launch day. It follows the
  player's local date. The server only takes a ranked round for a day that is
  "today" somewhere on Earth (UTC−12 to UTC+14), and only if it issued a start
  token for it (see Daily leaderboard). Calendar replays never ask for one.
- **Course of the day**: a seeded shuffle of the roster, played through in
  order so none repeats until every course has had a turn. Each cycle's order
  is frozen when the cycle starts (a committed `schedule.json`), so adding a
  course never changes past or current days; new courses join the next cycle.
  Pins and starts come from `hash(day, course, hole)`.
- **Real-world tie-in days** override the schedule: that day plays the major's
  course, and the rotation pauses and picks up again the day after.
- **18 holes.**
- **Only the first completed round of the day counts.** After that the player
  can replay today's course as often as they like, unranked.
- **Past days** are playable from a calendar, unranked. Their score shows
  next to that day's board but isn't saved to it.
- **Free play** stays: any course, random pins, unranked. The old
  per-course boards move to `/v1` with the old game (see `v2.md`).
- **Chip backspin** stays random to the player, but comes from
  `hash(day, hole, stroke)`, not `Math.random()`. The lip-out wobble in
  `step()` too. The game looks the same, and the server can replay a round
  (see Anti-cheat).
- **RULES_VERSION** bumps to 3 when the daily ships.

## Identity

- Pick a username on the first round you finish. 3–16 characters, unique
  regardless of case, a reserved list (admin, zander, …) and a profanity filter.
- Claiming a name creates a secret token (random 32 bytes), stored in
  `localStorage`. The server keeps only its hash.
- **Transfer**: "Play on another device" shows a link and QR code holding the
  token (`/claim#<token>`, in the fragment so it's never sent to the server
  in logs). Opening it on another device signs that device in.
- Regenerate the token if a link leaks; it signs out every other device.
- Existing players' visitor ids can claim a name and keep their old scores
  (a `player_visitors` table maps visitor ids to players).

## Leaderboards

- **Today**: strokes, then the time the server received the round.
- **Week, month, year**, each with several lists:
  - **Points**: each day, points = the share of the field you beat (0–100),
    summed over the period
  - **Best of**: best 5 of 7 days for the week, best 20 for the month
    and best 250 for the year (all about 70% of days)
  - **Every day**: only players who played every day of the period, ranked
    by total strokes
- Weeks start on Monday. A period is final once its last day has stopped
  being "today" anywhere (about a day after it ends); cache it from then.

## Anti-cheat

The client sends its shots (aim, power, chip or putt) instead of a score.
The Worker replays them with the same `green.ts` physics and works out the
score itself. Needs every random draw seeded and the physics on a fixed timestep.

## Extras

- **Share card**: "Short Game #123 · Pebble Beach · 68 (−4)", a line of emoji
  per hole (birdie, par, bogey…), and a link. Native share sheet, copy fallback.
- **Weekly major**: Thursday to Sunday on one course, one round a day with new
  pins each round, no cut. Its own leaderboard.
- **Real-world tie-ins**: in the week of a real major, the weekly major and the
  daily are on that course (when we have it). Driven by a dated list.
- **Challenge a friend**: a link to a fixed seed and course. Both of you play
  it and see each other's scores. Unranked.
- **Achievements**: badges on the profile. Chip-in, putt over 15 m, bogey-free
  round, under par, a 7-day streak, won a major, won a day…

## Checklist

### 1. Seeded, repeatable rounds
- [x] `daySeed(day)` and `courseForDay(schedule, day)` in `green.ts`; the
      caller passes in the frozen `schedule.json`. Checks in `green.check.ts`
- [x] Script that fills `schedule.json` to 60 days ahead: it keeps the
      started cycles and draws the rest as seeded shuffles of the roster at
      that point; a check that started cycles never change
      (against `origin/next` and `origin/main`, so it runs locally: CI
      doesn't run `pnpm check`)
- [x] Chip spin and the lip-out wobble from a per-stroke seed
      (`strokeRand(holeSeed, stroke)`). `step` and `simulate` take `rand`
      and have no `Math.random` fallback
- [x] Physics on a fixed timestep, independent of frame rate. The outcome
      already was; the scene now carries leftover time between frames, so a
      roll also plays at the same speed on any screen. The scene and
      `simulate` share `DT` from `green.ts`
- [x] Check: the same shots on the same seed give the same result every time

### 2. Daily mode
- [x] Mode switch: Today, past days, free play
- [x] Today: 18 holes on the day's course, day number in the header
- [x] Remember the day's first finished round locally; replays marked unranked
- [x] Calendar of past days with your score on each (the last 28 days)
- [x] Save an unfinished daily round locally so a reload doesn't lose it.
      Saved after every shot, ball spot included, so leaving or reloading
      can't restart a bad hole. Daily rounds post to no board until step 4

### 3. Usernames and tokens
- [x] Migration: `players (id, username COLLATE NOCASE UNIQUE, token_hash,
      country, created_at)` (`0003_players.sql`)
- [x] `POST /api/players` claim a name. The device makes the token and
      keeps it until the server confirms, so a lost reply can't lose the
      player. `GET /api/players?name=` says if a name is free
- [x] Auth by `Authorization: Bearer <token>`: `playerFrom` in
      `src/lib/players.ts`; `GET /api/players/me` uses it now
- [ ] Auth on the daily score post (step 4)
- [x] Name picker on first finish; check availability as they type. Also
      under Player in the menu, for anyone who skips it
- [x] Transfer link and QR code; `/claim` page signs the device in. It asks
      first, and warns when the device already has another player
- [x] Regenerate token (`POST /api/players/token`)
- [x] Migration: `player_visitors (visitor PRIMARY KEY, player_id)`; claiming
      a name links the device's visitor id

### 4. Daily leaderboard
- [x] Migration: `daily_rounds (player_id, day, course, holes, strokes,
      version, created_at, PRIMARY KEY (player_id, day))`; the key means the
      first round wins (`0004_daily_rounds.sql`)
- [x] Auth on the daily score post
- [x] A 401 clears the stored player: its token was renewed on another device
      (`lostToken` in `PlayerPanel.tsx`, which first tries a waiting token)
- [x] `POST /api/daily/start` issues a signed start token for today's day
      (only if that day is "today" somewhere); calendar replays skip it.
      Signed with the `DAILY_SECRET` Worker secret (`src/lib/daily.ts`)
- [x] `POST /api/daily` needs the start token, rejects a second round,
      `GET /api/daily?day=` board. A round posted less than 2 minutes
      after its start token is refused (`MIN_ROUND`)
- [x] Board after the round, with your position and the field size. A
      ranked round posts as soon as the player has a name, even later from
      the menu
- [x] Past day's score shown beside that day's board, not saved
      (`GET /api/daily?day=&strokes=` says where it would place)
- [x] Stop v2 using the old per-course boards: no free-play posts, no
      leaderboard in free play. Keep `/api/putting-scores` and the
      `putting_scores` table: `/v1` still uses them (see `v2.md`), and the
      visitor-id claim reads the table
- [x] `RULES_VERSION` is 3

### 5. Share
- [ ] Share card text and emoji grid
- [ ] Web Share API, copy fallback
- [ ] OG image per day (`/daily/123`) for link previews

### 6. Period leaderboards
- [ ] Points query (share of field beaten, summed)
- [ ] Best-of query (best 5 of 7, best 20 of month, best 250 of year)
- [ ] Every-day query
- [ ] `GET /api/boards?period=week|month|year&list=points|best|everyday`
- [ ] Cache periods once final (a day after they end)
- [ ] Boards UI with period and list tabs

### 7. Anti-cheat replay
- [ ] Client records shots (stroke, aim, power, type) per hole
- [ ] Post shots, not scores; the Worker replays with `green.ts` and scores it
- [ ] Reject rounds whose replay doesn't hole out
- [ ] Check the replay's CPU time fits Worker limits for 18 holes

### 8. Weekly major
- [ ] Course for each week (seeded, or from the real-world list)
- [ ] Rounds 1–4 Thursday to Sunday, one each day, new pins each round
- [ ] Major leaderboard, total over 4 rounds, each round shown
- [ ] Champions list

### 9. Real-world tie-ins
- [ ] Dated list of real majors and their courses
- [ ] Daily and weekly major follow it that week; the rotation pauses on
      those days; banner in the game

### 10. Challenge a friend
- [ ] Create a challenge (course and seed), get a link
- [ ] Challenge page with both scores

### 11. Achievements
- [ ] Decide the badge list and rules
- [ ] Work out badges on the server from replayed rounds
- [ ] Profile page: badges, streak, stats

### Every step
- [ ] Bump `RULES_VERSION` where scores stop being comparable
- [ ] Apply migrations with `--remote` before deploying
- [ ] Update `README.md`
- [ ] `pnpm build` and `pnpm check` pass
