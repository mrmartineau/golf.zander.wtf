// Daily game players (migrations/0003_players.sql). GET ?name= says if a
// username is free; POST claims one with the token the device made. See
// src/lib/players.ts.
import type { APIRoute } from 'astro'
import { env } from 'cloudflare:workers'
import { TOKEN, nameError } from '../../components/putting-greens/player'
import { hashToken, json, limited } from '../../lib/players'

export const prerender = false

const VISITOR = /^[0-9a-f-]{36}$/

export const GET: APIRoute = async ({ url }) => {
	const name = url.searchParams.get('name') ?? ''
	const error = nameError(name)
	if (error) return json({ available: false, error })
	const taken = await env.DB.prepare('SELECT 1 FROM players WHERE username = ?').bind(name).first()
	return json({ available: !taken })
}

export const POST: APIRoute = async ({ request }) => {
	const body: Record<string, unknown> = (await request.json().catch(() => null)) ?? {}
	const { name, visitor, token } = body
	if (typeof name !== 'string') return json({ error: 'Invalid name' }, 400)
	if (typeof token !== 'string' || !TOKEN.test(token)) return json({ error: 'Invalid token' }, 400)
	const error = nameError(name)
	if (error) return json({ error }, 400)
	if (await limited(request, env.SCORES_LIMIT)) return json({ error: 'Too many tries, try again soon' }, 429)
	const hash = await hashToken(token)
	const { country } = (request.cf ?? {}) as { country?: string }
	const link = typeof visitor === 'string' && VISITOR.test(visitor) ? visitor : null
	// One transaction. The unique username decides a race between two claims
	// for one name; the loser inserts no player, so links no visitor. A token
	// that already has a player is a conflict too: the device then asks
	// /api/players/me whose it is.
	const [claimed] = await env.DB.batch([
		env.DB.prepare('INSERT INTO players (username, token_hash, country) VALUES (?, ?, ?) ON CONFLICT DO NOTHING RETURNING id').bind(name, hash, country ?? null),
		// This device's old free-play scores become the player's.
		env.DB.prepare('INSERT INTO player_visitors (visitor, player_id) SELECT ?1, id FROM players WHERE token_hash = ?2 AND ?1 IS NOT NULL ON CONFLICT DO NOTHING').bind(link, hash),
	])
	if (!claimed.results.length) return json({ error: 'That name is taken' }, 409)
	return json({ name }, 201)
}
