// A new token for the Bearer token's player. The old one stops working, which
// signs out every other device: the fix for a leaked transfer link.
import type { APIRoute } from 'astro'
import { env } from 'cloudflare:workers'
import { TOKEN } from '../../../components/putting-greens/player'
import { bearer, hashToken, json, limited } from '../../../lib/players'

export const prerender = false

export const POST: APIRoute = async ({ request }) => {
	if (await limited(request, env.SCORES_LIMIT)) return json({ error: 'Too many tries, try again soon' }, 429)
	const old = bearer(request)
	if (!old) return json({ error: 'Unknown player' }, 401)
	const { token } = ((await request.json().catch(() => null)) ?? {}) as { token?: unknown }
	if (typeof token !== 'string' || !TOKEN.test(token)) return json({ error: 'Invalid token' }, 400)
	// Swaps only from the old token, so of two devices renewing at once, one gets the 401.
	const player = await env.DB.prepare('UPDATE players SET token_hash = ? WHERE token_hash = ? RETURNING username')
		.bind(await hashToken(token), await hashToken(old))
		.first<{ username: string }>()
	if (!player) return json({ error: 'Unknown player' }, 401)
	return json({ name: player.username })
}
