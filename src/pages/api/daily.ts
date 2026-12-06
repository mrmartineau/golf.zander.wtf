// The daily board (migrations/0004_daily_rounds.sql). GET ?day= returns the
// board, with your place when the request has your token, and where a score
// would place with &strokes=. POST saves a player's first round of the day.
// ponytail: the client reports its own card, so a cheat can post any valid
// card. Step 7 of docs/plans/daily.md replays the shots on the server.
import type { APIRoute } from 'astro'
import { env } from 'cloudflare:workers'
import { HOLES, MAX_STROKES, RULES_VERSION as VERSION, type Schedule, courseForDay, todaySomewhere } from '../../components/putting-greens/green'
import schedule from '../../components/putting-greens/schedule.json'
import { MIN_ROUND, checkStart } from '../../lib/daily'
import { json, playerFrom } from '../../lib/players'

export const prerender = false

const SCHEDULE = schedule as Schedule
const TOP = 50

async function board(db: D1Database, day: number, playerId?: number, strokes?: number) {
	// Fewest strokes, then the first to reach the server.
	const order = 'ORDER BY r.strokes, r.created_at, r.rowid'
	const [scores, field, me, would] = await db.batch([
		// ponytail: the place and would-place queries run even when unasked for: cheap, and one batch.
		db.prepare(`SELECT p.username AS name, r.strokes, p.country FROM daily_rounds r JOIN players p ON p.id = r.player_id WHERE r.day = ?1 AND r.version = ?2 ${order} LIMIT ?3`).bind(day, VERSION, TOP),
		db.prepare('SELECT count(*) AS n FROM daily_rounds WHERE day = ? AND version = ?').bind(day, VERSION),
		db.prepare(`SELECT place, strokes FROM (SELECT r.player_id, r.strokes, row_number() OVER (${order}) AS place FROM daily_rounds r WHERE r.day = ?1 AND r.version = ?2) WHERE player_id = ?3`).bind(day, VERSION, playerId ?? null),
		// A replay ranks after every round with as few strokes: they got there first.
		db.prepare('SELECT count(*) + 1 AS place FROM daily_rounds WHERE day = ? AND version = ? AND strokes <= ?').bind(day, VERSION, strokes ?? -1),
	])
	return {
		scores: scores.results,
		field: (field.results[0] as { n: number }).n,
		me: me.results[0] ?? null,
		would: strokes == null ? null : (would.results[0] as { place: number }).place,
	}
}

export const GET: APIRoute = async ({ url, request }) => {
	const day = Number(url.searchParams.get('day'))
	if (!courseForDay(SCHEDULE, day)) return json({ error: 'Invalid day' }, 400)
	const strokes = url.searchParams.has('strokes') ? Number(url.searchParams.get('strokes')) : undefined
	if (strokes != null && !(Number.isInteger(strokes) && strokes >= HOLES && strokes <= HOLES * MAX_STROKES)) return json({ error: 'Invalid strokes' }, 400)
	const player = await playerFrom(request, env.DB)
	return json(await board(env.DB, day, player?.id, strokes))
}

export const POST: APIRoute = async ({ request }) => {
	const body: Record<string, unknown> = (await request.json().catch(() => null)) ?? {}
	const { day, holes, start, version } = body
	const player = await playerFrom(request, env.DB)
	if (!player) return json({ error: 'Unknown player' }, 401)
	// A page loaded before the rules changed played the old game.
	if (version !== VERSION) return json({ error: 'The game has changed. Reload to play the new version.' }, 409)
	const course = typeof day === 'number' ? courseForDay(SCHEDULE, day) : undefined
	if (!course) return json({ error: 'Invalid day' }, 400)
	if (!Array.isArray(holes) || holes.length !== HOLES || !holes.every((n) => Number.isInteger(n) && n >= 1 && n <= MAX_STROKES)) {
		return json({ error: 'Invalid card' }, 400)
	}
	const d = day as number
	if (!todaySomewhere(SCHEDULE, d)) return json({ error: "That day is over everywhere, so it can't be ranked" }, 403)
	const issued = await checkStart(env.DAILY_SECRET, start, d)
	if (issued == null) return json({ error: "This round has no start from the server, so it can't be ranked" }, 403)
	if (Date.now() - issued < MIN_ROUND) return json({ error: 'That was too quick for 18 holes' }, 403)
	// A round takes minutes, so more than a few posts a minute from one IP is a script.
	const ip = request.headers.get('cf-connecting-ip') ?? 'unknown'
	if (!(await env.SCORES_LIMIT.limit({ key: `daily:${ip}` })).success) return json({ error: 'Too many scores, try again soon' }, 429)
	const strokes = (holes as number[]).reduce((s, n) => s + n, 0)
	const saved = await env.DB.prepare('INSERT INTO daily_rounds (player_id, day, course, holes, strokes, version) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING RETURNING 1')
		.bind(player.id, d, course, JSON.stringify(holes), strokes, VERSION)
		.first()
	if (!saved) return json({ error: 'You already have a round on this day' }, 409)
	return json({}, 201)
}
