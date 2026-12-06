// Run: node --experimental-strip-types src/components/putting-greens/green.check.ts
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { type Ball, type CourseData, type CourseInfo, type LidarHole, type Schedule, type Shot, addLidar, chipFor, courseForDay, dayNumber, LIDAR_SOURCES, daySeed, todaySomewhere, type Roll, startedCycles, strike, strokeRand, makeSurface, placeHole, rng, sampleGrid, signedDist, simulate, slope, smoothHoles, bandDist, smoothPoly, speedFor, step, stimpDecel } from './green.ts'

const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'))
const index = read('./courses.json') as { tags: Record<string, string>; courses: CourseInfo[] }
// Smoothed as the game smooths them in loadCourse, so the checks play the same shapes.
const courses: CourseData[] = index.courses.map((c) => {
	const holes = read(`./greens/${c.id}.json`).holes
	smoothHoles(holes)
	return { ...c, holes }
})
// Smoothing keeps every mapped point, adds points between them, and bends the edges.
{
	const sq: [number, number][] = [[0, 0], [20, 0], [20, 20], [0, 20]]
	const s = smoothPoly(sq)
	assert.equal(s.length, 4 * 6, 'at most 6 points an edge')
	for (const p of sq) assert.ok(s.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 1e-9), 'mapped point kept')
	assert.ok(signedDist([10, 0], s) < -0.5, 'edge bends')
	assert.ok(Math.max(...s.map((p) => signedDist(p, sq))) < 3, 'stays near the mapped shape')
	assert.deepEqual(smoothPoly([[0, 0], [1, 0]]), [[0, 0], [1, 0]], 'too few points: unchanged')
}
// An island in a lake is land; the lake round it is water and dug out.
{
	const sq = (r: number): [number, number][] => [[-r, -r], [r, -r], [r, r], [-r, r]]
	const h = { n: 1, par: 3, area: 100, outline: sq(5), approach: [0, -30] as [number, number], bunkers: [], fairway: [], water: [sq(40)], islands: [sq(15)], woods: [], greens: [], trees: [] }
	const s = makeSurface('test', h, 12, true)
	assert.equal(s.lie(0, 0), 'green', 'green on the island')
	assert.equal(s.lie(10, 0), 'rough', 'island ground is land')
	assert.equal(s.lie(25, 0), 'water', 'lake round the island')
	assert.ok(s.height(25, 0) < s.height(10, 0) - 0.5, 'lake dug, island not')
}
// bandDist matches signedDist, clamped to its band, on every water shape.
for (const c of courses)
	for (const h of c.holes)
		for (const w of h.water) {
			const d = bandDist(w, 1)
			const r = rng(h.n)
			// Half anywhere, half within 2 m of the edge, where it must be exact.
			for (let i = 0; i < 50; i++) {
				const [vx, vy] = w[i % w.length]
				const x = i % 2 ? r() * 160 - 80 : vx + (r() - 0.5) * 4
				const y = i % 2 ? r() * 160 - 80 : vy + (r() - 0.5) * 4
				const want = Math.max(-1, Math.min(1, signedDist([x, y], w)))
				assert.ok(Math.abs(d(x, y) - want) < 1e-9, `${c.id} ${h.n} bandDist`)
			}
		}
// Random numbers for checks that don't care which.
const R = rng(1)
// Holes whose LiDAR has known gaps, by course: they play on generated contours.
const GAPS: Record<string, number[]> = {}
// Greens with too few spots of 3% or less: pins go on their flattest tenth.
const STEEP: Record<string, number[]> = { 'pebble-beach': [9, 11], 'cypress-point': [4, 9, 18], merion: [5], 'sand-hills': [1, 14], lytham: [7] }

// Every course: 18 holes, an index entry that matches its greens, tags the index knows, a credited LiDAR source, full LiDAR or a known gap.
for (const c of courses) {
	assert.deepEqual(c.holes.map((h) => h.n), Array.from({ length: 18 }, (_, i) => i + 1), c.id)
	assert.equal(c.holeCount, c.holes.length, `${c.id} hole count`)
	const pars = c.holes.map((h) => h.par)
	assert.equal(c.par, pars.includes(null) ? null : pars.reduce<number>((s, p) => s + p!, 0), `${c.id} par`)
	assert.ok(c.tags.length && c.tags.every((t) => t in index.tags), `${c.id} tags`)
	assert.ok(LIDAR_SOURCES.includes(c.lidar), `${c.id}: LiDAR source ${c.lidar} isn't in LIDAR_SOURCES`)
	const lidar = read(`./lidar/${c.id}.json`).holes as Record<string, LidarHole>
	for (const h of c.holes) {
		const gap = GAPS[c.id]?.includes(h.n)
		const coverage = lidar[h.n]?.coverage ?? 'missing'
		assert.ok(gap ? coverage === 'partial' || coverage === 'none' : coverage === 'full', `${c.id} ${h.n} LiDAR coverage ${coverage}${gap ? ', on the gap list' : ''}`)
	}
}
// No greens or LiDAR file for a course the index doesn't list: it would ship as a dead chunk.
for (const dir of ['greens', 'lidar'])
	for (const f of readdirSync(new URL(`./${dir}/`, import.meta.url)))
		assert.ok(courses.some((c) => `${c.id}.json` === f), `${dir}/${f} has no course in courses.json`)

// Ball and pin are on the green, and the ball is (near enough) the farthest spot from the pin.
for (const c of courses)
	for (const h of c.holes) {
		const { pin, ball, distance } = placeHole(h.outline, rng(h.n))
		assert.ok(signedDist(pin, h.outline) < 0 && signedDist(ball, h.outline) < 0, `${c.id} ${h.n} on green`)
		for (const p of h.outline) assert.ok(Math.hypot(p[0] - pin[0], p[1] - pin[1]) < distance + 2.5, `${c.id} ${h.n} farthest`)
	}

// Flat green: a ball at stimpmeter speed rolls the stimp distance.
const hole = courses[0].holes[0]
const flat = makeSurface('x', hole, 13, true)
const start = placeHole(hole.outline, rng(1))
assert.ok(Math.abs(stimpDecel(13) - 0.42) < 0.01)
{
	const b: Ball = { x: -5, y: 0, vx: 1.83, vy: 0 }
	assert.equal(simulate(b, flat, [100, 100], R), 'stopped')
	const rolled = b.x + 5
	assert.ok(Math.abs(rolled - 13 * 0.3048) < 0.2, `stimp roll ${rolled}`)
}
// speedFor matches: a ball hit for 3 m stops about 3 m away.
{
	const b: Ball = { x: 0, y: 0, vx: speedFor(flat, 3), vy: 0 }
	assert.equal(simulate(b, flat, [100, 100], R), 'stopped')
	assert.ok(Math.abs(b.x - 3) < 0.1, `speedFor ${b.x}`)
}
// chipFor matches: a pitch carries most of the way, and with average backspin
// stops about d away. A little spin runs on past d; a fair amount checks it short.
for (const lie of ['fairway', 'bunker'] as const)
for (const d of [5, 15]) {
	const ends = Array.from({ length: 21 }, (_, i) => {
		const { h, vz } = chipFor(flat, d, lie)
		const b: Ball = { x: 0, y: 0, vx: h, vy: 0, vz, spin: i / 20 }
		let landed = 0
		for (let t = 0; t < 60 && !landed; t += 1 / 240) {
			simulate(b, flat, [100, 100], R, 1 / 240, 1 / 240)
			if (b.bounced) landed = b.x
		}
		assert.ok(landed / d > 0.75 && landed / d < 0.95, `${lie} ${d} carry ${landed}`)
		assert.equal(simulate(b, flat, [100, 100], R), 'stopped')
		return b.x
	})
	const mean = ends.reduce((s, x) => s + x, 0) / ends.length
	assert.ok(Math.abs(mean - d) < d * 0.05, `${lie} ${d} mean ${mean}`)
	assert.ok(ends[0] > d * 1.05 && ends[0] < d * 1.3, `${lie} ${d} little spin ${ends[0]}`)
	assert.ok(ends[20] > d * 0.85 && ends[20] < d * 0.97, `${lie} ${d} lots of spin ${ends[20]}`)
}
// A chip flies over the cup rather than dropping in.
{
	const { h, vz } = chipFor(flat, 10, 'rough')
	const b: Ball = { x: start.pin[0] - 1, y: start.pin[1], vx: h, vy: 0, vz }
	assert.notEqual(simulate(b, flat, start.pin, R), 'holed')
}
// A chip that comes down in the cup stays in.
{
	const b: Ball = { x: start.pin[0], y: start.pin[1], vx: 2, vy: 0, z: 0.01, vz: -3 }
	assert.equal(simulate(b, flat, start.pin, R), 'holed')
}
// A chip that comes down in water is lost, even with a hop left.
{
	const h = courses.flatMap((c) => c.holes).find((h) => h.water.length)!
	const s = makeSurface('x', h, 13, true)
	const [wx, wy] = h.water[0].reduce(([x, y], p) => [x + p[0] / h.water[0].length, y + p[1] / h.water[0].length], [0, 0])
	assert.equal(s.lie(wx, wy), 'water', 'water centre')
	const b: Ball = { x: wx, y: wy, vx: 2, vy: 0, z: 0.01, vz: -5 }
	assert.equal(step(b, s, [1e3, 1e3], 1 / 240, R), 'lost', 'lost on landing')
}
// Cup: a slow ball dead at it drops; a fast one does not.
{
	const pin = start.pin
	const slow: Ball = { x: pin[0] - 1, y: pin[1], vx: speedFor(flat, 1.3), vy: 0 }
	assert.equal(simulate(slow, flat, pin, R), 'holed')
	const fast: Ball = { x: pin[0] - 1, y: pin[1] + 0.03, vx: speedFor(flat, 8), vy: 0 }
	assert.notEqual(simulate(fast, flat, pin, R), 'holed')
}
// Sloped greens: a ball left on the green settles and never runs forever.
for (const h of courses[1].holes) {
	const s = makeSurface('aronimink', h, 12)
	const { ball } = placeHole(h.outline, rng(7))
	const b: Ball = { x: ball[0], y: ball[1], vx: 0, vy: 0 }
	assert.equal(simulate(b, s, [1e3, 1e3], R), 'stopped', `hole ${h.n} settles`)
}
// LiDAR: the sampler interpolates, and pins go on spots of 3% or less (6% on a steep green).
{
	const g = { x0: 0, y0: 0, step: 2, w: 2, h: 2, z: [0, 100, 200, 300] }
	assert.ok(Math.abs(sampleGrid(g, 1, 1) - 1.5) < 1e-9, 'bilinear centre')
	assert.ok(Math.abs(sampleGrid(g, 9, -9) - 1) < 1e-3, 'clamped corner')
	for (const c of courses) {
		addLidar(c.holes, read(`./lidar/${c.id}.json`).holes)
		for (const h of c.holes) {
			const s = makeSurface(c.id, h, c.stimp)
			const { pin, ball } = placeHole(h.outline, rng(3), s, h.approach)
			assert.ok(Math.hypot(...slope(s, ...pin)) <= (STEEP[c.id]?.includes(h.n) ? 0.06 : 0.03), `${c.id} ${h.n} pin on a gentle spot`)
			const lie = s.lie(...ball)
			assert.ok((lie === 'fairway' || lie === 'rough') && s.edge(...ball) >= 10 && s.edge(...ball) <= 20, `${c.id} ${h.n} ball starts off the green (${lie})`)
			const b: Ball = { x: ball[0], y: ball[1], vx: 0, vy: 0 }
			assert.equal(simulate(b, s, [1e3, 1e3], R), 'stopped', `${c.id} ${h.n} ball rests at the start`)
			assert.ok(Math.hypot(b.x - ball[0], b.y - ball[1]) < 0.01, `${c.id} ${h.n} ball stays on its spot`)
		}
	}
}
// Replay: the same hole seed and shots give the same strokes and finish every
// time; another seed gives other spin, so the chip finishes somewhere else.
{
	const c = courses[0]
	const h = c.holes[0]
	const s = makeSurface(c.id, h, c.stimp)
	const { pin, ball } = placeHole(h.outline, rng(11), s, h.approach)
	const play = (seed: number) => {
		const b: Ball = { x: ball[0], y: ball[1], vx: 0, vy: 0 }
		const path: [Roll, number, number][] = []
		for (let n = 1; n <= 6; n++) {
			const to = Math.hypot(pin[0] - b.x, pin[1] - b.y)
			const shot: Shot = { dir: [(pin[0] - b.x) / to, (pin[1] - b.y) / to], d: to }
			const rand = strokeRand(seed, n)
			strike(b, s, shot, rand)
			const end = simulate(b, s, pin, rand)
			path.push([end, b.x, b.y])
			if (end !== 'stopped') break
		}
		return path
	}
	assert.deepEqual(play(5), play(5), 'same seed, same round')
	assert.notDeepEqual(play(5)[0], play(6)[0], 'another seed, another chip')
}
// A lip-out turns by the stroke's random numbers: same numbers, same line.
{
	const pin = start.pin
	const lip = (rand: () => number) => {
		const b: Ball = { x: pin[0] - 1, y: pin[1] + 0.03, vx: speedFor(flat, 8), vy: 0 }
		simulate(b, flat, pin, rand)
		return [b.x, b.y]
	}
	assert.deepEqual(lip(strokeRand(1, 1)), lip(strokeRand(1, 1)), 'same lip-out')
	assert.notDeepEqual(lip(strokeRand(1, 1)), lip(strokeRand(2, 1)), 'lip-out uses the stroke seed')
}

// Day numbers follow the local calendar day; day 1 is launch day.
{
	const toy: Schedule = { launch: '2027-01-01', cycles: [['a', 'b'], ['c']] }
	assert.equal(dayNumber(toy, new Date(2026, 11, 31, 23, 59)), 0)
	assert.equal(dayNumber(toy, new Date(2027, 0, 1, 0, 1)), 1)
	assert.equal(dayNumber(toy, new Date(2027, 0, 1, 23, 59)), 1)
	assert.equal(dayNumber(toy, new Date(2027, 2, 29, 12)), 88, 'across a clock change')
	assert.deepEqual([0, 1, 2, 3, 4].map((d) => courseForDay(toy, d)), [undefined, 'a', 'b', 'c', undefined])
	// A cycle starts a day early here: its first day has begun somewhere on Earth.
	assert.deepEqual([[2026, 11, 30], [2026, 11, 31], [2027, 0, 1], [2027, 0, 2]].map(([y, m, d]) => startedCycles(toy, new Date(y, m, d, 12))), [0, 1, 1, 2])
	assert.notEqual(daySeed(1), daySeed(2))
	// Day 1 is 2027-01-01: today first at UTC+14 (10:00 UTC the day before), last at UTC−12 (until 12:00 UTC the day after).
	const at = (iso: string) => Date.parse(iso)
	assert.deepEqual(
		['2026-12-31T09:59Z', '2026-12-31T10:00Z', '2027-01-02T11:59Z', '2027-01-02T12:00Z'].map((t) => todaySomewhere(toy, 1, at(t))),
		[false, true, true, false],
	)
}
// The schedule: courses from the index, none twice in a cycle or two days running.
{
	const schedule = read('./schedule.json') as Schedule
	const ids = new Set(index.courses.map((c) => c.id))
	for (const [i, cycle] of schedule.cycles.entries()) {
		assert.ok(cycle.every((id) => ids.has(id)), `cycle ${i + 1}: a course not in the index`)
		assert.equal(new Set(cycle).size, cycle.length, `cycle ${i + 1}: a course twice`)
	}
	const days = schedule.cycles.flat()
	assert.ok(days.every((id, i) => id !== days[i - 1]), 'a course two days running')
	// Cycles that have started never change, nor does launch day once it has come.
	// Checked against next and main's schedules, so it runs locally only.
	const git = (...args: string[]) => execFileSync('git', args, { cwd: new URL('../../../', import.meta.url), stdio: ['ignore', 'pipe', 'ignore'] }).toString()
	for (const ref of ['origin/next', 'origin/main']) {
		try {
			git('rev-parse', '--verify', ref)
		} catch {
			console.warn(`No ${ref}: fetch it so the check can compare the schedule`)
			continue
		}
		let old: Schedule
		try {
			old = JSON.parse(git('show', `${ref}:src/components/putting-greens/schedule.json`))
		} catch {
			continue // no schedule on that branch yet
		}
		const started = startedCycles(old)
		if (started) assert.equal(schedule.launch, old.launch, `launch day changed from ${ref}`)
		assert.deepEqual(schedule.cycles.slice(0, started), old.cycles.slice(0, started), `a started cycle changed from ${ref}`)
	}
	const left = days.length - Math.max(0, dayNumber(schedule))
	if (left < 14) console.warn(`The daily schedule runs out in ${left} days: run scripts/putting-greens/schedule.ts`)
}
console.log('green.check ok')
