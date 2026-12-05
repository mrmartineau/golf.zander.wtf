// Coverage of every course in courses.json: holes with an OSM green, holes
// with full LiDAR, and the gaps. Reads the files the fetch scripts wrote:
//   node scripts/putting-greens/coverage.mjs
import { existsSync, readFileSync } from 'node:fs'

const read = (url) => (existsSync(url) ? JSON.parse(readFileSync(url, 'utf8')) : null)
const GAME = new URL('../../src/components/putting-greens/', import.meta.url)
const { courses } = read(new URL('./courses.json', import.meta.url))

let gaps = 0
for (const c of courses) {
	const greens = read(new URL(`greens/${c.id}.json`, GAME))
	const lidar = read(new URL(`lidar/${c.id}.json`, GAME))
	const holes = greens?.holes.map((h) => h.n) ?? []
	const by = { full: [], partial: [], none: [], missing: [] }
	for (const n of holes) by[lidar?.holes[n]?.coverage ?? 'missing'].push(n)
	const notes = [
		!greens && 'no greens file',
		greens && holes.length < 18 && `OSM greens missing for ${18 - holes.length} holes`,
		!lidar && greens && 'no LiDAR file',
		...['partial', 'none', 'missing'].filter((k) => lidar && by[k].length).map((k) => `${k}: ${by[k].join(', ')}`),
	].filter(Boolean)
	if (notes.length) gaps++
	console.log(`${c.id.padEnd(16)} greens ${String(holes.length).padStart(2)}/18  LiDAR ${String(by.full.length).padStart(2)}/18  ${notes.join('; ') || 'ok'}`)
}
console.log(`\n${courses.length} courses, ${gaps} with gaps`)
