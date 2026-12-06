# Plan: better ground, real scenery and an Iconic 18

Three parts, for v2 (see `v2.md`). Branch from `next`, PRs into `next`.

1. **Ground**: smooth bunkers, greens, fairways and water. Add streams.
2. **Scenery**: real land and sea round each hole, past the 160 m square.
   The 7th at Pebble Beach sits above the sea, so show the sea.
3. **Iconic 18**: a course made of famous holes from the other courses.

Part 3 needs the 21 courses, which are on `feat/courses` (batch 1). Merge
that into `next` first.

## Why it looks rough today

- Shapes are raw OSM points joined by straight lines (`scene.ts`
  `groundTexture`, `path()`). OSM maps a bunker with 8–15 points, and
  `fetch-greens.mjs` simplifies them again (0.3–0.6 m). So corners show.
- Streams are missing. `fetch-greens.mjs` asks only for water *areas*
  (`natural=water`, `golf=water_hazard`). Most creeks are *lines* in OSM
  (`waterway=stream`), for example Rae's Creek.
- Bunkers are flat sand colour with a thin stroke. No raked texture, no
  shadow under the lip.
- Water is a flat, see-through plane.
- Past 160 m there is only a flat green ring (`buildTerrain`, `far`). The
  LiDAR also fades to flat near the edge (`green.ts` `surveyed`, the
  `ponytail:` note). So cliffs, dunes and the sea are all lost.
- OSM is fetched only 60 m round each green (`AROUND`).

## 1. Ground

### Smooth shapes
- [ ] One `smoothPoly(p)` in `green.ts` (Chaikin, 3 passes, keep closed).
      Run it once per hole in `loadCourse`, on `outline`, `greens`,
      `bunkers`, `fairway`, `water` and `woods`. Then the physics (`lie`,
      `height`) and the paint use the same shapes.
- [ ] Keep `fetch-greens.mjs` as it is: data stays small, and the smoothing
      can be tuned without a refetch.
- [ ] Check in `green.check.ts`: after smoothing, every hole still places a
      pin and a ball.

### Streams
- [ ] `fetch-greens.mjs`: also get `way[waterway~"^(stream|river|brook|ditch|canal)$"]`.
- [ ] Turn each line into a polygon at fetch time: offset both sides by
      half its `width` tag (default 2.5 m stream, 8 m river), round ends.
      It then joins `water`, so the water lie, the carved bed and the
      paint all work with no new code.

### Detail on the ground
- [ ] Bunkers: raked sand (fine lines, a little noise), a dark band just
      inside the edge for the shadow of the lip, a soft grass edge.
- [ ] Soft edges where the grass cuts meet (rough to first cut to fringe):
      a 0.3 m blur, not a hard line.
- [ ] Water: a canvas normal map that moves each frame, mostly opaque, a
      lighter band at the bank. No new texture files.
- [ ] Raise the terrain mesh detail near bunkers only if the lip still
      shows steps at 0.45 m. Check first.

## 2. Scenery

The idea: get real height and land cover for about 600 m round each hole.
Put a sea plane at sea level. Where the land is lower than the sea, the sea
shows. No coastline polygons to join up.

### Data
- [ ] `fetch-lidar.mjs`: write one `far` grid per **course**, not per hole:
      the course area plus 500 m, at 10 m. About 100 KB a course. Holes use
      their `at` to find their part.
- [ ] Write the course `base` (metres above sea level) into the LiDAR file.
      Heights stay relative, as now. Sea level is `-base`.
- [ ] No-data cells (often the sea) become 2 m below sea level.
- [ ] `fetch-greens.mjs`: one more query per course, for the same area:
      `natural=coastline|beach|sand|cliff|bare_rock|water|wood|scrub|heath`,
      `landuse=forest|grass`, `building`, every `golf=fairway|green|bunker`.
      Simplify at 2 m. Save as `far` in the course's greens file.

### Draw
- [ ] Replace the flat `far` ring with a mesh from the `far` grid. Remove
      the fade to flat at the 160 m edge in `surveyed`; blend the 4 m grid
      into the far grid instead.
- [ ] A big sea plane at sea level, with the same water material. White
      foam painted where land meets sea.
- [ ] A far texture (about 1 px per metre) painted from the `far` land
      cover: beach, rock on steep ground, other holes' fairways and greens,
      woods, roofs.
- [ ] Trees in far woods: low-detail, one instanced mesh, thinned with
      distance.
- [ ] Two tree shapes: broad leaf and conifer, picked by the OSM
      `leaf_type` tag (Augusta's pines, Cypress Point's cypress).
- [ ] Rough colour per course tag: browner fescue for `links`.
- [ ] Mobile: half the far grid detail, no far trees past 300 m.

### Check
- [ ] Screenshots before and after: Pebble Beach 7 and 18, Augusta 12 and
      13, TPC Sawgrass 17, Merion 11, Royal Birkdale 12. Dev server with
      `--host 127.0.0.1`.
- [ ] Frame rate on a phone stays where it is now.

## 3. Iconic 18

A course in `courses.json` with `picks` in place of `osm` (the `holes` key is
already the OSM hole filter):

```json
{ "id": "iconic", "name": "Iconic 18", "picks": [["pebble-beach", 7], ["augusta", 13], …], "tags": ["iconic"] }
```

- [ ] `scripts/putting-greens/compose.mjs`: copies each picked hole into
      `greens/iconic.json` and `lidar/iconic.json`, with its part of the far
      grid and far land cover. It adds `from: { course, n }` and the source
      course's `stimp` to each hole. Run it after the fetch scripts. The
      fetch scripts skip courses with `picks`.
- [ ] The game loads it like any other course. No runtime change to
      `loadCourse`.
- [ ] Where code keys on `course.id` (sand, pine straw and flag colours in
      `PALETTE`, `HILLS`, the `makeSurface` seed, the stimp label), use
      `hole.from?.course ?? course.id`. Then a hole looks and plays the same
      as on its home course.
- [ ] Hole label: "Hole 3 · Pebble Beach 7th".
- [ ] Picker: an "Iconic" group at the top.
- [ ] It joins free play and the daily rotation like other courses.
- [ ] `green.check.ts`: every pick exists, and its LiDAR is `full`.

### Draft holes (check each in OSM and LiDAR before use)

| # | Hole | Why |
|---|------|-----|
| 1 | Oakmont 1 | Green runs away from you, stimp 14 |
| 2 | Pinehurst No. 2, 5 | Turtleback green |
| 3 | Merion East 11 | Baffling Brook round the green |
| 4 | National Golf Links 4 | The Redan |
| 5 | Shinnecock Hills 11 | Tiny green on a hill |
| 6 | Pine Valley 10 | The deep pot bunker in front |
| 7 | Riviera 6 | A bunker in the middle of the green |
| 8 | Royal Birkdale 12 | Par 3 in the dunes |
| 9 | Fishers Island 5 | Biarritz green by the Sound |
| 10 | Augusta National 12 | Golden Bell, Rae's Creek in front |
| 11 | Augusta National 13 | Azalea, the creek in front |
| 12 | Whistling Straits 17 | Lake Michigan below |
| 13 | Kiawah Island 17 | Over water |
| 14 | Pacific Dunes 11 | Par 3 by the ocean |
| 15 | Cypress Point 16 | Over the ocean |
| 16 | Pebble Beach 7 | Small green above the sea |
| 17 | TPC Sawgrass 17 | The island green |
| 18 | Pebble Beach 18 | Along the sea wall |

Reserves: Augusta 16, Pebble Beach 8 and 17, Shinnecock 7, Winged Foot
West 10.

## Rules and scores

Smoother shapes and streams change lies and heights. `RULES_VERSION` is
already 3 on `next` and v2 is not live, so no bump if this ships with v2.
If it ships after v2 launches, bump it.

## Order of PRs into `next`

1. Smooth shapes and streams
2. Ground detail (bunkers, edges, water)
3. Far data (`far` grid, `base`, far land cover)
4. Far scenery (mesh, sea, far texture, trees)
5. Iconic 18 (after `feat/courses` batch 1 is in `next`)

Each: `pnpm build`, `pnpm check`, screenshots. Update `README.md` for new
scripts and data.
