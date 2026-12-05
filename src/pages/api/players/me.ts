// Who the Bearer token belongs to. The /claim page uses it to sign a device in.
import type { APIRoute } from 'astro'
import { env } from 'cloudflare:workers'
import { json, playerFrom } from '../../../lib/players'

export const prerender = false

export const GET: APIRoute = async ({ request }) => {
	const player = await playerFrom(request, env.DB)
	if (!player) return json({ error: 'Unknown player' }, 401)
	return json({ name: player.username })
}
