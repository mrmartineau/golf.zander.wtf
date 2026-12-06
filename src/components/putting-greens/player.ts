// The daily game's player: a username and a secret token. Shared by the game,
// the /claim page and the players API, so all three agree on the name rules.

export const KEY = 'player'
export const NAME = /^[A-Za-z0-9_-]{3,16}$/
const RESERVED = new Set(['admin', 'administrator', 'mod', 'moderator', 'staff', 'support', 'official', 'system', 'root', 'zander', 'mrmartineau', 'shortgame', 'golf', 'anonymous', 'null', 'undefined'])
// ponytail: a substring list, so it also blocks a few innocent names
// (Scunthorpe) and misses spellings it doesn't list. Add words when one gets through.
const BLOCKED = ['fuck', 'shit', 'cunt', 'nigg', 'fagg', 'rapist', 'nazi', 'hitler', 'porn', 'pussy', 'whore', 'slut', 'bitch', 'wank', 'twat', 'retard', 'kike', 'tranny']
const UNLEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', _: '', '-': '' }

/** What's wrong with a username, or null when it's allowed. Taken names are the server's to say. */
export function nameError(name: string): string | null {
	if (!NAME.test(name)) return '3–16 letters, numbers, _ or -'
	const lower = name.toLowerCase()
	const plain = lower.replace(/[0-9_-]/g, (c) => UNLEET[c] ?? c)
	// zander2 or admin_1 is still zander or admin.
	const bare = lower.replace(/[_-]/g, '').replace(/\d+$/, '')
	if (RESERVED.has(plain) || RESERVED.has(bare) || BLOCKED.some((w) => plain.includes(w))) return 'Pick another name'
	return null
}

export type Player = { name: string; token: string }
/** 32 random bytes, base64url. The device makes its own token; the server keeps only its SHA-256. */
export const TOKEN = /^[A-Za-z0-9_-]{43}$/
const NEXT = 'player-next'

// Storage can be blocked (private window). Then the player lasts for this page only.
const store = {
	get: (k: string) => {
		try {
			return localStorage.getItem(k)
		} catch {
			return null
		}
	},
	set: (k: string, v: string) => {
		try {
			localStorage.setItem(k, v)
			return true
		} catch {
			return false
		}
	},
	remove: (k: string) => {
		try {
			localStorage.removeItem(k)
		} catch {
			// Nothing was saved.
		}
	},
}

export function loadPlayer(): Player | null {
	try {
		const p = JSON.parse(store.get(KEY) ?? 'null')
		return typeof p?.name === 'string' && typeof p?.token === 'string' ? p : null
	} catch {
		return null
	}
}

/** False when storage is blocked. */
export const savePlayer = (p: Player) => store.set(KEY, JSON.stringify(p))
export const clearPlayer = () => store.remove(KEY)

function newToken() {
	const bytes = crypto.getRandomValues(new Uint8Array(32))
	return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/**
 * The token for a claim or a new link, saved before it is sent. If the reply
 * is lost, the server may have taken it anyway: `waitingToken` keeps it so
 * the device can check, and not lose the player.
 */
let memo: string | null = null
export function nextToken() {
	let t = waitingToken()
	if (!t || !TOKEN.test(t)) {
		t = newToken()
		// Storage blocked: keep it for this page, so a retry here can still check it.
		memo = store.set(NEXT, t) ? null : t
	}
	return t
}
export const waitingToken = () => store.get(NEXT) ?? memo
export function clearNext() {
	store.remove(NEXT)
	memo = null
}

/** The link that signs another device in. The token is in the fragment, which browsers never send to the server. */
export const claimLink = (token: string) => `${location.origin}/claim#${token}`
