// Server side of the daily game's players (src/pages/api/players*). A token is
// 32 random bytes, base64url. The database keeps only its SHA-256.
export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

export function newToken() {
	const bytes = crypto.getRandomValues(new Uint8Array(32))
	return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export async function hashToken(token: string) {
	const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
	return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** The token in `Authorization: Bearer <token>`, or undefined. */
export const bearer = (request: Request) => /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(request.headers.get('authorization') ?? '')?.[1]

/** The player whose token is in `Authorization: Bearer <token>`, or null. */
export async function playerFrom(request: Request, db: D1Database) {
	const token = bearer(request)
	if (!token) return null
	return db.prepare('SELECT id, username FROM players WHERE token_hash = ?').bind(await hashToken(token)).first<{ id: number; username: string }>()
}

/** Claims and token changes are rare, so a few a minute from one IP is a script. */
export async function limited(request: Request, limiter: RateLimit) {
	const ip = request.headers.get('cf-connecting-ip') ?? 'unknown'
	return !(await limiter.limit({ key: `players:${ip}` })).success
}
