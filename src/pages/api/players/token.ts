// A new token for the Bearer token's player. The old one stops working, which
// signs out every other device: the fix for a leaked transfer link.
import type { APIRoute } from 'astro'
import { env } from 'cloudflare:workers'
import { hashToken, json, limited, newToken, playerFrom } from '../../../lib/players'

export const prerender = false

export const POST: APIRoute = async ({ request }) => {
	if (await limited(request, env.SCORES_LIMIT)) return json({ error: 'Too many tries, try again soon' }, 429)
	const player = await playerFrom(request, env.DB)
	if (!player) return json({ error: 'Unknown player' }, 401)
	const token = newToken()
	await env.DB.prepare('UPDATE players SET token_hash = ? WHERE id = ?').bind(await hashToken(token), player.id).run()
	return json({ name: player.username, token })
}
