import { Show, createEffect, createSignal, createUniqueId, onCleanup } from 'solid-js'
import { encode } from 'uqr'
import { KEY, type Player, claimLink, clearNext, clearPlayer, loadPlayer, nameError, nextToken, savePlayer, waitingToken } from './player'

// One player per device, shared by every panel on the page, and kept in step
// with other tabs: /claim or a new link in another tab changes it.
const [player, setPlayer] = createSignal<Player | null>(loadPlayer())
addEventListener('storage', (e) => e.key === KEY && setPlayer(loadPlayer()))
export { player }

function adopt(p: Player) {
	savePlayer(p)
	clearNext()
	setPlayer(p)
}

/** Takes the waiting token if the server already has it: a claim or new link whose reply was lost. */
async function settle() {
	const token = waitingToken()
	if (!token) return false
	const r = await fetch('/api/players/me', { headers: { authorization: `Bearer ${token}` } }).catch(() => null)
	if (!r?.ok) return false
	adopt({ name: ((await r.json()) as { name: string }).name, token })
	return true
}
settle()

/** The server no longer knows `token`: take a waiting token it has, or what another tab saved, or sign out. */
export async function lostToken(token: string) {
	if (await settle()) return
	const now = loadPlayer()
	if (now && now.token !== token) setPlayer(now)
	else {
		clearPlayer()
		setPlayer(null)
	}
}

const error = async (r: Response) => ((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? 'Something went wrong. Try again.'

/** Pick a username, or, once picked, sign in another device or make a new link. */
export default function PlayerPanel(props: { visitor: string }) {
	return (
		<Show when={player()} fallback={<PickName visitor={props.visitor} />}>
			{(p) => <Signed player={p()} />}
		</Show>
	)
}

function PickName(props: { visitor: string }) {
	const [name, setName] = createSignal('')
	// What the server said about the name in the box: free, taken, or still asking.
	const [free, setFree] = createSignal<boolean | null>(null)
	const [sending, setSending] = createSignal(false)
	const [failed, setFailed] = createSignal('')
	const problem = () => (name() ? nameError(name()) : null)
	// The menu and the done dialog can both hold this form.
	const id = createUniqueId()

	let ask: AbortController | undefined
	let wait: ReturnType<typeof setTimeout> | undefined
	onCleanup(() => clearTimeout(wait))
	createEffect(() => {
		const n = name()
		ask?.abort()
		clearTimeout(wait)
		setFree(null)
		if (!n || nameError(n)) return
		// Ask once typing stops for a moment, not on every key.
		wait = setTimeout(async () => {
			ask = new AbortController()
			try {
				const r = await fetch(`/api/players?name=${encodeURIComponent(n)}`, { signal: ask.signal })
				setFree(((await r.json()) as { available: boolean }).available)
			} catch {
				// Aborted, or offline: the claim says if it's taken.
			}
		}, 300)
	})

	async function claim(e: SubmitEvent) {
		e.preventDefault()
		if (problem()) return
		setSending(true)
		setFailed('')
		try {
			// The name as sent: the box can change while the request is out.
			const n = name()
			const token = nextToken()
			const r = await fetch('/api/players', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: n, visitor: props.visitor, token }) })
			if (r.ok) return adopt({ name: n, token })
			// Taken, unless an earlier try with this token got the name and its reply was lost.
			if (r.status === 409) {
				if (!(await settle())) setFree(false)
				return
			}
			setFailed(await error(r))
		} catch {
			setFailed("Couldn't reach the server. Try again.")
		} finally {
			setSending(false)
		}
	}

	return (
		<form class="pg-submit" onSubmit={claim}>
			<label for={id}>Pick a name for the daily leaderboard</label>
			<div class="pg-submit-row">
				<input id={id} class="zui-input" minLength={3} maxLength={16} required value={name()} onInput={(e) => setName(e.currentTarget.value.trim())} autocomplete="username" spellcheck={false} aria-describedby={`${id}-status`} />
				<button class="zui-button zui-button-color-accent" type="submit" disabled={sending() || !!problem() || free() === false}>
					Claim
				</button>
			</div>
			<p id={`${id}-status`} class="pg-muted" aria-live="polite">
				{problem() ?? (free() === true ? `${name()} is free.` : free() === false ? `${name()} is taken.` : '3–16 letters, numbers, _ or -. You can use it on your other devices.')}
			</p>
			<Show when={failed()}>
				<p class="pg-error">{failed()}</p>
			</Show>
		</form>
	)
}

function Signed(props: { player: Player }) {
	const [open, setOpen] = createSignal(false)
	const [renew, setRenew] = createSignal<'ask' | 'sending' | 'error' | null>(null)
	const [copied, setCopied] = createSignal<'Copied' | "Couldn't copy" | null>(null)
	const link = () => claimLink(props.player.token)

	let qr!: HTMLCanvasElement
	createEffect(() => {
		if (!open()) return
		const { data, size } = encode(link(), { border: 2 })
		// Dark on light whatever the theme: not every camera reads an inverted code.
		const css = getComputedStyle(document.documentElement)
		qr.width = qr.height = size
		const g = qr.getContext('2d')!
		g.fillStyle = css.getPropertyValue('--color-white')
		g.fillRect(0, 0, size, size)
		g.fillStyle = css.getPropertyValue('--color-black')
		data.forEach((row, y) => row.forEach((dark, x) => dark && g.fillRect(x, y, 1, 1)))
	})

	async function copy() {
		setCopied(await navigator.clipboard.writeText(link()).then(() => 'Copied' as const, () => "Couldn't copy" as const))
		setTimeout(() => setCopied(null), 2000)
	}

	async function newLink() {
		setRenew('sending')
		try {
			const token = nextToken()
			const r = await fetch('/api/players/token', {
				method: 'POST',
				headers: { authorization: `Bearer ${props.player.token}`, 'content-type': 'application/json' },
				body: JSON.stringify({ token }),
			})
			if (r.ok) {
				adopt({ name: props.player.name, token })
				setRenew(null)
				return
			}
			// The old token is dead: an earlier try worked and its reply was lost, or another device made a new link.
			if (r.status === 401) {
				await lostToken(props.player.token)
				return setRenew(null)
			}
			throw new Error()
		} catch {
			setRenew('error')
		}
	}

	return (
		<div class="pg-player">
			<p>
				You're <strong>{props.player.name}</strong>.
			</p>
			<div class="pg-submit-row">
				<button class="zui-button zui-button-variant-outline" type="button" aria-expanded={open()} onClick={() => setOpen(!open())}>
					<i class="ph ph-device-mobile" aria-hidden="true" /> Play on another device
				</button>
			</div>
			<Show when={open()}>
				<p>Scan this, or open the link, on the other device. Keep it to yourself: anyone with it plays as you.</p>
				<canvas ref={qr} class="pg-qr" role="img" aria-label="QR code of the sign-in link" />
				<div class="pg-submit-row">
					<input class="zui-input" readOnly value={link()} aria-label="Sign-in link" onFocus={(e) => e.currentTarget.select()} />
					<button class="zui-button" type="button" onClick={copy}>
						{copied() ?? 'Copy'}
					</button>
				</div>
				<Show
					when={renew()}
					fallback={
						<button class="zui-button zui-button-variant-ghost" type="button" onClick={() => setRenew('ask')}>
							Link leaked? Make a new one
						</button>
					}
				>
					<p>A new link signs you out on every other device. Sign them in again with the new one.</p>
					<div class="pg-submit-row">
						<button class="zui-button zui-button-variant-outline" type="button" disabled={renew() === 'sending'} onClick={() => setRenew(null)}>
							Cancel
						</button>
						<button class="zui-button zui-button-color-destructive" type="button" disabled={renew() === 'sending'} onClick={newLink}>
							Make a new link
						</button>
					</div>
					<Show when={renew() === 'error'}>
						<p class="pg-error">Couldn't make a new link. Try again.</p>
					</Show>
				</Show>
			</Show>
		</div>
	)
}
