// Daily game players (migrations/0003_players.sql). GET ?name= says if a
// username is free; POST claims one and returns its token, the only time the
// token leaves the server. See src/lib/players.ts.
import type { APIRoute } from 'astro'
import { env } from 'cloudflare:workers'
import { nameError } from '../../components/putting-greens/player'
import { hashToken, json, limited, newToken } from '../../lib/players'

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
	const { name, visitor } = body
	if (typeof name !== 'string') return json({ error: 'Invalid name' }, 400)
	const error = nameError(name)
	if (error) return json({ error }, 400)
	if (await limited(request, env.SCORES_LIMIT)) return json({ error: 'Too many tries, try again soon' }, 429)
	const token = newToken()
	const { country } = (request.cf ?? {}) as { country?: string }
	// The unique username decides a race between two claims for one name.
	const player = await env.DB.prepare('INSERT INTO players (username, token_hash, country) VALUES (?, ?, ?) ON CONFLICT DO NOTHING RETURNING id')
		.bind(name, await hashToken(token), country ?? null)
		.first<{ id: number }>()
	if (!player) return json({ error: 'That name is taken' }, 409)
	// This device's old free-play scores become the player's.
	if (typeof visitor === 'string' && VISITOR.test(visitor)) {
		await env.DB.prepare('INSERT INTO player_visitors (visitor, player_id) VALUES (?, ?) ON CONFLICT DO NOTHING').bind(visitor, player.id).run()
	}
	return json({ name, token }, 201)
}
