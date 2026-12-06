# Plan: more courses

Add about 25 of the world's top courses that have open 1 m LiDAR. Separate
from the daily game work (`daily.md`): every course added here joins free
play straight away, and the daily rotation once that ships. Ships with the
daily as v2: see `v2.md` for branches, shared ground and the order of work.

## Constraints

- Real slopes need open 1 m (or better) LiDAR. No LiDAR, no course. Generated
  contours stay as the fallback only for holes where the data has gaps.
- `greens.json` is 240 KB for 4 courses and imported statically in
  `Putting.tsx`. At 30 courses that's ~1.8 MB in the bundle, so split it first.
- LiDAR files are ~300 KB a course and already lazy-loaded. Fine.
- Facts only: course and hole names, no logos or club branding.

## Candidates

USGS 3DEP (US, works today):
Pebble Beach, Cypress Point, Pinehurst No. 2, Oakmont, Merion (East),
Pine Valley, National Golf Links, Winged Foot (West), Bethpage Black,
Sand Hills, Chicago Golf Club, Fishers Island, Riviera, Whistling Straits
(Straits), Kiawah Island (Ocean), TPC Sawgrass (Stadium), Pacific Dunes.

Environment Agency (England, works today):
Sunningdale (Old), Royal St George's, Royal Liverpool, Royal Lytham &
St Annes, Swinley Forest, Ganton.

Scottish Remote Sensing Portal (new source, patchy coverage):
St Andrews (Old), Muirfield, Carnoustie (Championship), Royal Dornoch
(Championship), Turnberry (Ailsa).

## Checklist

### Groundwork
- [x] Split `greens.json` into a small index (id, name, country, tags, hole
      count, par) plus one lazy-loaded file per course, like `lidar/`
- [x] Load a course's greens file with its LiDAR in one load (`loadCourse`).
      Store the pending load before it can finish: today a course with no
      LiDAR file sets `true` synchronously, then `setUp` overwrites it with
      the Promise and the hole stays locked (PR #4 review)
- [x] Move the course list out of `fetch-greens.mjs` into a shared
      `scripts/putting-greens/courses.json` (id, name, OSM element as
      `way/123` or `relation/456`, stimp, LiDAR source, tags)
- [x] Replace `major` with `tags` (e.g. `major-2026`, `open-rota`, `links`)
      so the picker and real-world tie-ins can group courses
- [x] New APIs read courses from the index. Leave `/api/putting-scores`
      on its hard-coded 4: it's v1's API now (see `v2.md`). The daily API
      reads `schedule.json`, which `schedule.ts` draws from the index
- [x] `fetch-lidar.mjs`: pick the source from `courses.json`, not `courseId === 'birkdale'`
- [x] `fetch-lidar.mjs` writes a `coverage` field per hole (`full`, `partial`,
      `none`) into the course's LiDAR file; `addLidar` only sets
      `hole.lidar` for `full`, so other holes use the generated contours
- [x] Coverage report per course from those fields: holes with OSM green,
      holes with LiDAR, gaps
- [x] Add a check to `green.check.ts`: every course has 18 holes, every green
      has `coverage: full` or is on an allow-list of known gaps, every hole
      places a pin and ball

### Course picker
- [x] Picker that scales to 30 courses: free play is grouped by country, and
      a search box matches the name, country and tags
- [x] Per-course attribution (OSM plus LiDAR source) under the menu. The
      index has each course's `lidar`. A new source goes in `LIDAR_SOURCES`
      (green.ts), or `pnpm check` fails, and needs its credit in `SLOPES`
      (Putting.tsx)

### Batch 1: USGS (17)
- [x] Check OSM has all 18 greens (and bunkers, fairways) for each; fix
      upstream in OSM where it's missing, don't hand-edit JSON. Six OSM areas
      hold more than 1 course: a `holes` filter picks the right 18. Winged
      Foot's OSM holes don't say West or East, but their names are West's
- [x] Fetch greens and LiDAR, run the checks
- [ ] Play-test each course
- [x] Set stimp per course (a guess: tune after play-testing)

### Batch 2: Environment Agency (6)
- [x] Check OSM: all 6 have 18 holes with greens (and bunkers, fairways).
      Sunningdale's OSM area holds the Old and New courses: a `holes` filter
      picks the Old. Swinley Forest has no par in OSM, which is right: the
      club has none
- [x] Fetch greens and LiDAR, run the checks
- [ ] Play-test each course
- [x] Set stimp per course (a guess: tune after play-testing)

### Batch 3: Scotland (5)
- [ ] Check the Scottish portal's coverage for each course
- [ ] Add a Scottish source to `fetch-lidar.mjs` (likely a GeoTIFF download
      per tile rather than WCS)
- [ ] Fetch, check, play-test; drop any course without full coverage

### Later, if sources allow
- [ ] New Zealand (LINZ): Cape Kidnappers, Tara Iti
- [ ] Australia (ELVIS): Royal Melbourne (West), Kingston Heath
- [ ] Northern Ireland / Ireland: Royal County Down, Royal Portrush, Ballybunion

### Wrap up
- [ ] Update `README.md` (course list, data sources, scripts)
- [ ] `pnpm build` and `pnpm check` pass
