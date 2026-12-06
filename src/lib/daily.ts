// Start tokens for the daily board (src/pages/api/daily*): `<day>.<issued ms>.<HMAC>`,
// signed with the DAILY_SECRET Worker secret. The server issues one only
// while the day is today somewhere, and takes a round only with one.
// ponytail: a guess at the fastest real 18 holes. Raise it if quick rounds
// look scripted; step 7's server replay is the real check.
/** A round posted sooner than this after its start token is a script. */
export const MIN_ROUND = 2 * 60_000

const enc = new TextEncoder()
const b64url = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const unb64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))

function key(secret: string | undefined) {
	if (!secret) throw new Error('DAILY_SECRET is not set: see README.md')
	return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])
}

export async function startToken(secret: string | undefined, day: number, at = Date.now()) {
	const msg = `${day}.${at}`
	return `${msg}.${b64url(await crypto.subtle.sign('HMAC', await key(secret), enc.encode(msg)))}`
}

/** When the start token for `day` was issued, or null if it isn't one of ours. */
export async function checkStart(secret: string | undefined, token: unknown, day: number) {
	const m = typeof token === 'string' ? /^(\d+)\.(\d+)\.([A-Za-z0-9_-]{43})$/.exec(token) : null
	if (!m || Number(m[1]) !== day) return null
	const ok = await crypto.subtle.verify('HMAC', await key(secret), unb64url(m[3]), enc.encode(`${m[1]}.${m[2]}`))
	return ok ? Number(m[2]) : null
}
