// Add cycles to the daily schedule until it runs at least `days` days past
// today (or past launch day, before launch). Each new cycle is a seeded
// shuffle of the courses in the index at the time, so adding a course never
// changes a day that is already scheduled. Run by hand, then commit:
//   node --experimental-strip-types scripts/putting-greens/schedule.ts [days=60]
import { readFileSync, writeFileSync } from 'node:fs'
import { type CourseInfo, type Schedule, dayNumber, hash, rng } from '../../src/components/putting-greens/green.ts'

const GAME = new URL('../../src/components/putting-greens/', import.meta.url)
const file = new URL('schedule.json', GAME)
const schedule: Schedule = JSON.parse(readFileSync(file, 'utf8'))
const roster = (JSON.parse(readFileSync(new URL('courses.json', GAME), 'utf8')).courses as CourseInfo[]).map((c) => c.id)

const until = Math.max(1, dayNumber(schedule)) + Number(process.argv[2] ?? 60)
let days = schedule.cycles.flat().length
const before = schedule.cycles.length
while (days < until) {
	const rand = rng(hash(`cycle-${schedule.cycles.length + 1}`))
	const cycle = [...roster]
	for (let i = cycle.length - 1; i > 0; i--) {
		const j = Math.floor(rand() * (i + 1))
		;[cycle[i], cycle[j]] = [cycle[j], cycle[i]]
	}
	// Not the same course two days running, across the join.
	if (cycle.length > 1 && cycle[0] === schedule.cycles.at(-1)?.at(-1)) [cycle[0], cycle[1]] = [cycle[1], cycle[0]]
	schedule.cycles.push(cycle)
	days += cycle.length
}

// One cycle a line, so a diff shows exactly what was added.
const cycles = schedule.cycles.map((c) => `\t\t${JSON.stringify(c)}`).join(',\n')
writeFileSync(file, `{\n\t"launch": ${JSON.stringify(schedule.launch)},\n\t"cycles": [\n${cycles}\n\t]\n}\n`)
console.log(`added ${schedule.cycles.length - before} cycles; the schedule runs to day ${days}`)
