// Pull the greens of every course in courses.json from OpenStreetMap. Writes
// src/components/putting-greens/greens/<course>.json and the game's course
// index, src/components/putting-greens/courses.json. Run by hand:
//   node scripts/putting-greens/fetch-greens.mjs [cacheDir]
// COURSES=id,id fetches only those courses; the others keep their index entry.
// A course's `holes: { tag, match }` keeps only the hole lines whose tag matches
// the regex (missing tag = ''), for an OSM area that holds more than 1 course.
// Raw Overpass answers are cached in cacheDir (default: a temp dir) so a rerun
// only reprocesses. Data © OpenStreetMap contributors, ODbL.
import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const OVERPASS = [
	'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
	'https://overpass-api.de/api/interpreter',
	'https://overpass.private.coffee/api/interpreter',
]
const LIST = JSON.parse(readFileSync(new URL('./courses.json', import.meta.url), 'utf8'))
// 'way/123' or 'relation/456' → Overpass's way(123) or rel(456)
const osmQuery = (el) => {
	const [, type, id] = el.match(/^(way|relation)\/(\d+)$/) ?? []
	if (!type) throw new Error(`Bad OSM element ${el}`)
	return `${type === 'way' ? 'way' : 'rel'}(${id})`
}
const AROUND = 45 // metres of surroundings kept round each green

const cache = process.argv[2] ?? join(tmpdir(), 'putting-greens-osm')
mkdirSync(cache, { recursive: true })

async function overpass(query) {
	for (let attempt = 0; attempt < 6; attempt++) {
		const url = OVERPASS[attempt % OVERPASS.length]
		try {
			const res = await fetch(url, {
				method: 'POST',
				headers: { 'User-Agent': 'lab-putting-greens/1.0', 'Content-Type': 'application/x-www-form-urlencoded' },
				body: new URLSearchParams({ data: query }),
				signal: AbortSignal.timeout(180_000),
			})
			if (res.ok) return await res.json()
			console.warn(`${url} → ${res.status}`)
		} catch (e) {
			console.warn(`${url} → ${e.message}`)
		}
		await new Promise((r) => setTimeout(r, 2000 * 2 ** attempt))
	}
	throw new Error('Overpass failed')
}

async function raw(course) {
	const file = join(cache, `${course.id}.json`)
	if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'))
	const q = `[out:json][timeout:170];
${osmQuery(course.osm)};map_to_area->.c;
way(area.c)[golf=green]->.g;
(
  way(area.c)[golf~"^(green|hole|bunker|fairway)$"];
  relation(area.c)[golf~"^(green|bunker|fairway)$"];
  node(around.g:${AROUND + 15})[natural=tree];
  way(around.g:${AROUND + 15})[natural~"^(wood|water|scrub)$"];
  way(around.g:${AROUND + 15})[landuse=forest];
  way(around.g:${AROUND + 15})[golf=water_hazard];
  way(around.g:${AROUND + 15})[golf=lateral_water_hazard];
  relation(around.g:${AROUND + 15})[natural=water];
  relation(around.g:${AROUND + 15})[golf~"^(lateral_)?water_hazard$"];
  way(around.g:${AROUND + 15})[waterway~"^(stream|river|brook|ditch|drain|canal)$"];
);
out geom;`
	const data = await overpass(q)
	writeFileSync(file, JSON.stringify(data))
	return data
}

// --- geometry --------------------------------------------------------------
const R = 6371008.8
const project = (c) => ({ lat, lon }) => [
	+(((lon - c.lon) * Math.PI) / 180 * R * Math.cos((c.lat * Math.PI) / 180)).toFixed(2),
	// y points north, scene maps it to -z
	+(((lat - c.lat) * Math.PI) / 180 * R).toFixed(2),
]
const area = (p) => Math.abs(p.reduce((s, [x, y], i) => { const [x2, y2] = p[(i + 1) % p.length]; return s + x * y2 - x2 * y }, 0) / 2)
const centroid = (geom) => {
	const n = geom.length - (geom[0].lat === geom.at(-1).lat && geom[0].lon === geom.at(-1).lon ? 1 : 0)
	let lat = 0, lon = 0
	for (let i = 0; i < n; i++) { lat += geom[i].lat; lon += geom[i].lon }
	return { lat: lat / n, lon: lon / n }
}
const inside = ([x, y], poly) => {
	let c = false
	for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
		const [xi, yi] = poly[i], [xj, yj] = poly[j]
		if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c
	}
	return c
}
const segDist = ([px, py], [ax, ay], [bx, by]) => {
	const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy
	const t = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)) : 0
	return Math.hypot(px - ax - t * dx, py - ay - t * dy)
}
const polyDist = (p, poly) => inside(p, poly) ? 0 : Math.min(...poly.map((a, i) => segDist(p, a, poly[(i + 1) % poly.length])))
// Douglas–Peucker
function simplify(pts, tol) {
	if (pts.length < 3) return pts
	let max = 0, idx = 0
	for (let i = 1; i < pts.length - 1; i++) {
		const d = segDist(pts[i], pts[0], pts.at(-1))
		if (d > max) { max = d; idx = i }
	}
	if (max <= tol) return [pts[0], pts.at(-1)]
	return [...simplify(pts.slice(0, idx + 1), tol).slice(0, -1), ...simplify(pts.slice(idx), tol)]
}
const ring = (geom, proj, tol = 0.3) => {
	let p = geom.map(proj)
	if (p.length > 1 && p[0][0] === p.at(-1)[0] && p[0][1] === p.at(-1)[1]) p = p.slice(0, -1)
	// simplify open ring by splitting at the far point so the closure survives
	const s = simplify([...p, p[0]], tol).slice(0, -1)
	return s.length >= 3 ? s : p
}
// A stream line as a strip of water: each point pushed half the width to either side.
// ponytail: square ends and no mitre limit; a sharp bend pinches. Fine for creeks.
const strip = (pts, width) => {
	const side = pts.map((p, i) => {
		const a = pts[Math.max(i - 1, 0)], b = pts[Math.min(i + 1, pts.length - 1)]
		const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
		return [((a[1] - b[1]) / len) * width / 2, ((b[0] - a[0]) / len) * width / 2]
	})
	const r = (v) => +v.toFixed(2)
	return [...pts.map((p, i) => [r(p[0] + side[i][0]), r(p[1] + side[i][1])]), ...pts.map((p, i) => [r(p[0] - side[i][0]), r(p[1] - side[i][1])]).reverse()]
}
// A polygon cut to the square of half-width `half` round the green
// (Sutherland–Hodgman): Lake Michigan is one ring, hundreds of km long.
const clip = (poly, half = 100) => {
	let out = poly
	for (const [axis, sign] of [[0, 1], [0, -1], [1, 1], [1, -1]]) {
		const keep = (p) => sign * p[axis] <= half
		const cut = (a, b) => {
			const t = (sign * half - a[axis]) / (b[axis] - a[axis])
			return [+(a[0] + (b[0] - a[0]) * t).toFixed(2), +(a[1] + (b[1] - a[1]) * t).toFixed(2)]
		}
		const src = out
		out = []
		src.forEach((b, i) => {
			const a = src[(i + src.length - 1) % src.length]
			if (keep(b)) {
				if (!keep(a)) out.push(cut(a, b))
				out.push(b)
			} else if (keep(a)) out.push(cut(a, b))
		})
	}
	return tidy(out)
}
// Clipping a shape that bends in and out of the square joins its pieces along
// the edge, leaving repeated points and spikes that run out and back on one
// line. Drop each point that repeats its neighbour or sits on a straight line
// between its neighbours, until none do.
const tidy = (p) => {
	for (let i = 0; p.length > 3 && i < p.length; ) {
		const [a, b, c] = [p[(i + p.length - 1) % p.length], p[i], p[(i + 1) % p.length]]
		const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])
		if (Math.abs(cross) < 1e-6) {
			p = p.filter((_, k) => k !== i)
			i = Math.max(0, i - 1)
		} else i++
	}
	return p
}
// Points at most `step` metres apart, so a split lands near where the line
// crosses an edge, and a segment that only passes through the square has
// points in it.
const densify = (pts, step = 2) =>
	pts.flatMap((p, i) => {
		if (!i) return [p]
		const a = pts[i - 1]
		const n = Math.ceil(Math.hypot(p[0] - a[0], p[1] - a[1]) / step)
		return Array.from({ length: n }, (_, k) => [a[0] + ((p[0] - a[0]) * (k + 1)) / n, a[1] + ((p[1] - a[1]) * (k + 1)) / n])
	})
// The parts of a line where keep(point) holds, each with one point past either
// end so it joins what is beyond.
const runs = (pts, keep) => {
	const out = []
	let run = null
	pts.forEach((p, i) => {
		if (keep(p)) {
			if (!run) out.push((run = i ? [pts[i - 1]] : []))
			run.push(p)
		} else if (run) {
			run.push(p)
			run = null
		}
	})
	return out.filter((r) => r.length > 1)
}
const STREAM_WIDTH = { river: 8, canal: 6 } // metres, when OSM has no width tag; else 2.5
// A multipolygon's ways joined end to end into closed rings: OSM often draws
// one ring as several ways.
const joinWays = (ways) => {
	const key = (p) => `${p.lat},${p.lon}`
	const left = [...ways]
	const out = []
	while (left.length) {
		let ring = left.shift()
		for (let grew = true; grew && key(ring[0]) !== key(ring.at(-1)); ) {
			grew = false
			const i = left.findIndex((w) => key(w[0]) === key(ring.at(-1)) || key(w.at(-1)) === key(ring.at(-1)))
			if (i < 0) break
			const [w] = left.splice(i, 1)
			ring = [...ring, ...(key(w[0]) === key(ring.at(-1)) ? w : [...w].reverse()).slice(1)]
			grew = true
		}
		out.push(ring)
	}
	return out
}
const members = (e, inner) => joinWays((e.members ?? []).filter((m) => (m.role === 'inner') === inner && m.geometry).map((m) => m.geometry))
// Polygons of a way or the outer rings of a relation, as lat/lon rings.
const rings = (e) => (e.type === 'way' ? [e.geometry] : members(e, false))
// The holes in a relation: an island in a lake.
const holesIn = (e) => (e.type === 'way' ? [] : members(e, true))

// --- per course ------------------------------------------------------------
const ATTRIBUTION = '© OpenStreetMap contributors (ODbL)'
const GAME = new URL('../../src/components/putting-greens/', import.meta.url)
mkdirSync(new URL('greens/', GAME), { recursive: true })
const index = { attribution: ATTRIBUTION, tags: LIST.tags, courses: [] }
const ONLY = process.env.COURSES?.split(',')
if (ONLY?.some((id) => !LIST.courses.some((c) => c.id === id))) throw new Error(`COURSES has an id that isn't in courses.json: ${ONLY}`)
const before = ONLY ? JSON.parse(readFileSync(new URL('courses.json', GAME), 'utf8')).courses : []
for (const course of LIST.courses) {
	const { id, name, country, tags, stimp, lidar } = course
	if (ONLY && !ONLY.includes(id)) {
		const old = before.find((c) => c.id === id)
		if (!old) throw new Error(`${id} isn't in the index yet: add it to COURSES`)
		index.courses.push({ ...old, id, name, country, tags, stimp, lidar })
		continue
	}
	const { elements } = await raw(course)
	const tag = (e, k, v) => e.tags?.[k] === v
	const greens = elements.filter((e) => tag(e, 'golf', 'green')).flatMap((e) => rings(e).map((g) => ({ e, g, c: centroid(g) })))
	const only = course.holes && new RegExp(course.holes.match)
	const holes = elements.filter((e) => tag(e, 'golf', 'hole') && e.geometry && (!only || only.test(e.tags[course.holes.tag] ?? '')))
	const isWater = (e) => tag(e, 'natural', 'water') || tag(e, 'golf', 'water_hazard') || tag(e, 'golf', 'lateral_water_hazard')
	const extra = {
		bunker: elements.filter((e) => tag(e, 'golf', 'bunker')).flatMap(rings),
		fairway: elements.filter((e) => tag(e, 'golf', 'fairway')).flatMap(rings),
		water: elements.filter(isWater).flatMap(rings),
		islands: elements.filter(isWater).flatMap(holesIn),
		woods: elements.filter((e) => tag(e, 'natural', 'wood') || tag(e, 'landuse', 'forest') || tag(e, 'natural', 'scrub')).flatMap(rings),
	}
	const trees = elements.filter((e) => e.type === 'node' && tag(e, 'natural', 'tree'))
	// Not culverts: a stream in a pipe under the course.
	const streams = elements.filter((e) => e.type === 'way' && e.tags?.waterway && (!e.tags.tunnel || e.tags.tunnel === 'no') && e.geometry?.length > 1)

	const byHole = new Map()
	for (const h of holes) {
		// The first number: '7', '7 - #2' or 'Black - 7'.
		const n = Number(/\d+/.exec(h.tags.ref)?.[0])
		if (!(n >= 1 && n <= 18) || byHole.has(n)) continue
		// The green the hole line ends on: nearest to its last node.
		const end = h.geometry.at(-1)
		const proj = project(end)
		let best = null, bestD = Infinity
		for (const gr of greens) {
			const d = polyDist([0, 0], gr.g.map(proj))
			if (d < bestD) { bestD = d; best = gr }
		}
		if (best && bestD < 40) byHole.set(n, { h, gr: best })
		else console.warn(`${course.id} hole ${n}: no green within 40 m of the hole line end (${bestD.toFixed(0)} m)`)
	}

	const outHoles = []
	for (const [n, { h, gr }] of [...byHole].sort((a, b) => a[0] - b[0])) {
		const proj = project(gr.c)
		const outline = ring(gr.g, proj)
		const near = (polys, tol = 0.6) =>
			polys
				.map((g) => ring(g, proj, tol))
				.filter((p) => p.some(([x, y]) => Math.hypot(x, y) < AROUND + 30) && !(area(p) === area(outline) && p[0][0] === outline[0][0]))
				// skip the green itself showing up as a fairway/bunker overlap
				.filter((p) => !(Math.abs(area(p) - area(outline)) < 1 && Math.hypot(p[0][0] - outline[0][0], p[0][1] - outline[0][1]) < 1))
		// Where the approach comes from: the hole line's second-last point.
		const from = proj(h.geometry.at(-2) ?? h.geometry[0])
		// Water by its distance, not its corners: a lake's shore can be far off
		// while the green sits on an island in it (TPC Sawgrass 17).
		const nearArea = (polys) =>
			polys.map((g) => clip(ring(g, proj, 0.8))).filter((p) => p.length >= 3 && polyDist([0, 0], p) < AROUND + 30)
		const areas = nearArea(extra.water)
		// Streams inside the square, less the stretches OSM already maps as water areas.
		const open = ([x, y]) => Math.abs(x) < 85 && Math.abs(y) < 85 && !areas.some((a) => inside([x, y], a))
		const water = [
			...areas,
			...streams.flatMap((e) =>
				runs(densify(e.geometry.map(proj)), open).map((line) =>
					strip(simplify(line, 0.3), parseFloat(e.tags.width) || STREAM_WIDTH[e.tags.waterway] || 2.5),
				),
			),
		]
		const otherGreens = greens.filter((o) => o !== gr).map((o) => ring(o.g, proj)).filter((p) => p.some(([x, y]) => Math.hypot(x, y) < AROUND + 20))
		outHoles.push({
			n,
			// Not "Stadium 4" or "Black 4": the game already shows the number.
			...(h.tags.name && !/\d/.test(h.tags.name) ? { name: h.tags.name } : {}),
			par: parseInt(h.tags.par, 10) || null,
			// The green's centre: the origin of its local metres (for LiDAR).
			at: [+gr.c.lat.toFixed(7), +gr.c.lon.toFixed(7)],
			area: Math.round(area(outline)),
			outline,
			approach: [+(from[0]).toFixed(1), +(from[1]).toFixed(1)],
			bunkers: near(extra.bunker, 0.4),
			fairway: near(extra.fairway, 0.8),
			water,
			islands: nearArea(extra.islands),
			woods: near(extra.woods, 1),
			greens: otherGreens,
			trees: trees.map(proj).filter(([x, y]) => Math.hypot(x, y) < AROUND + 15),
		})
	}
	const missing = Array.from({ length: 18 }, (_, i) => i + 1).filter((n) => !byHole.has(n))
	if (missing.length) throw new Error(`${course.id}: missing holes ${missing.join(', ')}`)
	const dest = new URL(`greens/${course.id}.json`, GAME)
	writeFileSync(dest, JSON.stringify({ attribution: ATTRIBUTION, holes: outHoles }))
	console.log(`${course.id}: ${outHoles.length} holes, ${(readFileSync(dest).length / 1024).toFixed(0)} KB`)
	const pars = outHoles.map((h) => h.par)
	index.courses.push({ id, name, country, tags, stimp, lidar, holeCount: outHoles.length, par: pars.includes(null) ? null : pars.reduce((a, b) => a + b, 0) })
}

writeFileSync(new URL('courses.json', GAME), JSON.stringify(index))
console.log(`wrote the index, ${index.courses.length} courses`)
