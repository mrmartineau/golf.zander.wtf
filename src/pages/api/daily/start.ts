// A start token for today's daily round, asked for when the round begins.
// Calendar replays don't ask: they are never ranked. See src/lib/daily.ts.
import type { APIRoute } from 'astro'
import { env } from 'cloudflare:workers'
import { type Schedule, courseForDay, todaySomewhere } from '../../../components/putting-greens/green'
import schedule from '../../../components/putting-greens/schedule.json'
import { startToken } from '../../../lib/daily'
import { json } from '../../../lib/players'

export const prerender = false

export const POST: APIRoute = async ({ request }) => {
	const { day } = ((await request.json().catch(() => null)) ?? {}) as { day?: unknown }
	const s = schedule as Schedule
	if (typeof day !== 'number' || !courseForDay(s, day) || !todaySomewhere(s, day)) return json({ error: "That day isn't today anywhere" }, 400)
	return json({ start: await startToken(env.DAILY_SECRET, day) })
}
