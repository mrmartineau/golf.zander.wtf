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

export function loadPlayer(): Player | null {
	try {
		const p = JSON.parse(localStorage.getItem(KEY) ?? 'null')
		return typeof p?.name === 'string' && typeof p?.token === 'string' ? p : null
	} catch {
		return null
	}
}

/** False when storage is blocked (private window): signed in for this page only. */
export function clearPlayer() {
	try {
		localStorage.removeItem(KEY)
	} catch {
		// Storage blocked: nothing was saved.
	}
}

export function savePlayer(p: Player) {
	try {
		localStorage.setItem(KEY, JSON.stringify(p))
		return true
	} catch {
		return false
	}
}

/** The link that signs another device in. The token is in the fragment, which browsers never send to the server. */
export const claimLink = (token: string) => `${location.origin}/claim#${token}`
