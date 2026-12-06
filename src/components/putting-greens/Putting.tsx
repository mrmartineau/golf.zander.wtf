/** @jsxImportSource solid-js */
import { For, type JSX, Show, createEffect, createMemo, createSignal, on, onCleanup, onMount } from 'solid-js'
import index from './courses.json'
import schedule from './schedule.json'
import { type CourseData, type CourseInfo, type HoleData, type LidarHole, type LidarSource, type Pt, type Schedule, type Shot, addLidar, smoothHoles, courseForDay, dayNumber, daySeed, hash, todaySomewhere, isChip, placeHole, RULES_VERSION, rng, HOLES, MAX_STROKES, yd } from './green'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger, Dialog, DialogBody, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Popover } from '@mrmartineau/zui/solid'
import Minimap from './Minimap'
import PlayerPanel, { lostToken, player } from './PlayerPanel'
import { GreenScene, type SlopeStyle } from './scene'
import { playChip, playHit, playHole, playLand } from './sound'
import './putting-greens.css'

const { courses: COURSES, tags: TAGS } = index as { courses: CourseInfo[]; tags: Record<string, string> }
// The tag shown under a course's name, such as its major.
const tagline = (c: CourseInfo) => TAGS[c.tags[0]] ?? c.country
// Free play's list: by country, then name. A search matches the name, country and tags.
const byCountry = [...COURSES].sort((a, b) => a.country.localeCompare(b.country) || a.name.localeCompare(b.name))
const findText = (c: CourseInfo) => [c.name, c.country, ...c.tags.map((t) => TAGS[t] ?? t)].join(' ').toLowerCase()
// The credit for each LiDAR source, under the menu.
const SLOPES: Record<LidarSource, () => JSX.Element> = {
	'usgs-3dep': () => (
		<>
			Slopes from <a href="https://www.usgs.gov/3d-elevation-program" target="_blank" rel="noopener">USGS 3DEP</a> LiDAR.
		</>
	),
	ea: () => <>Slopes contain Environment Agency information © Environment Agency and/or database right.</>,
}
// A course's greens and surveyed heights, loaded when it is first played.
const GREENS = import.meta.glob<{ holes: HoleData[] }>('./greens/*.json', { import: 'default' })
const LIDAR = import.meta.glob<{ holes: Record<string, LidarHole> }>('./lidar/*.json', { import: 'default' })
// One load per course. Stored before it can finish, so a second call never starts another.
const loads = new Map<string, Promise<CourseData>>()
function loadCourse(c: CourseInfo) {
	let load = loads.get(c.id)
	if (!load) {
		load = (async () => {
			const [{ holes }, lidar] = await Promise.all([
				GREENS[`./greens/${c.id}.json`](),
				// No LiDAR file: generated contours. A file that fails to load fails the
				// whole load, so a re-pick retries it rather than keeping the fallback.
				LIDAR[`./lidar/${c.id}.json`]?.(),
			])
			addLidar(holes, lidar?.holes)
			smoothHoles(holes)
			return { ...c, holes }
		})()
		// A failed load is tried again next time.
		load.catch(() => loads.delete(c.id))
		loads.set(c.id, load)
	}
	return load
}
const TOUCH = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches
const PAR = 3 // a pitch on and two putts
type Mode = 'round' | 'free'
type Note = { text: string; tone: 'good' | 'bad' | 'info'; next?: boolean } | null
type DayBoard = { scores: { name: string; strokes: number; country: string | null }[]; field: number; me: { place: number } | null; would: number | null }
const SUFFIX: Record<string, string> = { one: 'st', two: 'nd', few: 'rd', other: 'th' }
const ordinal = (n: number) => `${n}${SUFFIX[new Intl.PluralRules('en', { type: 'ordinal' }).select(n)]}`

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
		} catch {
			// Storage blocked (private window): the name just isn't remembered.
		}
	},
}

const json = {
	get: <T,>(k: string, fallback: T): T => {
		try {
			return JSON.parse(store.get(k) ?? '') ?? fallback
		} catch {
			return fallback
		}
	},
	set: (k: string, v: unknown) => store.set(k, JSON.stringify(v)),
}

// --- daily -------------------------------------------------------------------
const SCHEDULE = schedule as Schedule
const today = () => dayNumber(SCHEDULE)
const courseOfDay = (d: number) => COURSES.findIndex((c) => c.id === courseForDay(SCHEDULE, d))
const launchDate = () => {
	const [y, m, d] = SCHEDULE.launch.split('-').map(Number)
	return new Date(y, m - 1, d).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })
}
/**
 * A daily round as it stands, saved at every stroke and every rest, so a
 * reload or leaving it loses nothing. `shot` is a stroke still rolling: on
 * resume it is played again from `spot`, and the seeded physics sends the
 * ball exactly where it went, so a bad shot can't be taken again.
 */
type Progress = { card: (number | null)[]; hole: number; putts: number; spot: Pt; hits: number; shot?: Shot; start?: string }
/**
 * The first finished round of a day on this device. Ranked when it was played
 * on the day; `start` is the server's start token, `posted` once it's on the board.
 */
type DayResult = { card: number[]; ranked: boolean; start?: string; posted?: boolean }
const sum = (card: (number | null)[]) => card.reduce<number>((s, n) => s + (n ?? 0), 0)
const parText = (shots: number, holes: number) => {
	const d = shots - holes * PAR
	return d > 0 ? `+${d}` : d ? `${d}` : 'E'
}

function visitorId() {
	let v = store.get('reactions-visitor')
	if (!v) {
		v = crypto.randomUUID()
		store.set('reactions-visitor', v)
	}
	return v
}

export default function Putting() {
	let host!: HTMLDivElement
	let root!: HTMLDivElement
	let scene: GreenScene | undefined
	// Today's course behind the first pick, else the last one played.
	const firstCourse = [courseOfDay(today()), COURSES.findIndex((c) => c.id === store.get('putting-course'))].find((i) => i >= 0) ?? 0
	const [courseIdx, setCourseIdx] = createSignal(firstCourse)
	const [holeIdx, setHoleIdx] = createSignal(0)
	const [mode, setMode] = createSignal<Mode>('round')
	const [putts, setPutts] = createSignal(0)
	const [card, setCard] = createSignal<(number | null)[]>(Array(HOLES).fill(null))
	const [roundSeed, setRoundSeed] = createSignal(Math.floor(Math.random() * 1e9))
	const [holed, setHoled] = createSignal(false)
	const [rolling, setRolling] = createSignal(false)
	const [aim, setAim] = createSignal<number | null>(null)
	const [toPin, setToPin] = createSignal(0)
	// The minimap's hole, painted ground and pin: null until the hole is placed.
	const [map, setMap] = createSignal<{ hole: HoleData; ground: HTMLCanvasElement; pin: Pt; start: Pt } | null>(null)
	const [ballAt, setBallAt] = createSignal<Pt>([0, 0])
	// Every shot's path on this hole, the one rolling now last.
	const [trail, setTrail] = createSignal<Pt[][]>([])
	const extend = (p: Pt) =>
		setTrail((t) => {
			const path = t.at(-1)
			if (!path) return t
			const [x, y] = path.at(-1)!
			// ponytail: a point every 25 cm, plenty at minimap scale
			return Math.hypot(p[0] - x, p[1] - y) < 0.25 ? t : [...t.slice(0, -1), [...path, p]]
		})
	const [note, setNote] = createSignal<Note>(null)
	const [top, setTop] = createSignal(false)
	const [slopeOn, setSlopeOn] = createSignal(false)
	// On the green the player picks arrows or contour lines. Off it, always contour lines.
	const [slopeStyle, setSlopeStyle] = createSignal<SlopeStyle>(store.get('putting-slope-style') === 'arrows' ? 'arrows' : 'contours')
	// The lie only counts once the ball stops, so the view doesn't swap mid-roll.
	// map() is null until the hole is placed: before that there's no ground to ask.
	const onGreen = createMemo<boolean>((prev) => (rolling() || !map() ? prev : !isChip(scene!.lieAt(ballAt()))), false)
	// A tip points at Slope until it is used or dismissed.
	const [slopeSeen, setSlopeSeen] = createSignal(Boolean(store.get('putting-slope-seen')))
	const seeSlope = () => {
		setSlopeSeen(true)
		store.set('putting-slope-seen', '1')
	}
	const [menu, setMenu] = createSignal(false)
	// iPhone Safari can't put a page element full screen, so the button hides there.
	const doc = document as Document & { webkitFullscreenEnabled?: boolean; webkitFullscreenElement?: Element; webkitExitFullscreen?: () => void }
	const canFull = Boolean(doc.fullscreenEnabled || doc.webkitFullscreenEnabled)
	const [full, setFull] = createSignal(false)
	const toggleFull = () => {
		const el = root as HTMLElement & { webkitRequestFullscreen?: () => void }
		if (doc.fullscreenElement || doc.webkitFullscreenElement) (doc.exitFullscreen?.bind(doc) ?? doc.webkitExitFullscreen?.bind(doc))?.()
		else (el.requestFullscreen?.bind(el) ?? el.webkitRequestFullscreen?.bind(el))?.()
	}
	// Every visit starts by asking for a course. The rules open after it on a first visit.
	const [pick, setPick] = createSignal(true)
	const [help, setHelp] = createSignal(false)
	const donePick = () => {
		if (!pick()) return
		setPick(false)
		if (!store.get('putting-help-seen')) setHelp(true)
	}
	const closeHelp = () => {
		setHelp(false)
		store.set('putting-help-seen', '1')
	}
	const [finished, setFinished] = createSignal(false)
	// The scorecard dialog can be closed and opened again; the round stays finished.
	const [doneOpen, setDoneOpen] = createSignal(false)
	// Dialogs slide in from the right on wide screens and up from the bottom on phones.
	const wide = matchMedia('(min-width: 52rem)')
	const [side, setSide] = createSignal<'right' | 'bottom'>(wide.matches ? 'right' : 'bottom')
	const onWide = () => setSide(wide.matches ? 'right' : 'bottom')
	wide.addEventListener('change', onWide)
	onCleanup(() => wide.removeEventListener('change', onWide))
	// A question to answer before something throws away a round.
	const [ask, setAsk] = createSignal<{ title: string; body: string; run: () => void } | null>(null)
	const [board, setBoard] = createSignal<DayBoard | null>(null)
	const [boardError, setBoardError] = createSignal(false)
	const [postError, setPostError] = createSignal('')
	let lastSpot: Pt = [0, 0]
	let noteTimer = 0
	// The day of a daily round; null for a free round or free play.
	const [day, setDay] = createSignal<number | null>(null)
	const [ranked, setRanked] = createSignal(false)
	// Read from storage again before each use and write, so another tab's rounds aren't lost.
	const [results, setResults] = createSignal<Record<number, DayResult>>({})
	const [progress, setProgress] = createSignal<Record<number, Progress>>({})
	// Today's number, read again whenever the start screen or the menu opens, so a page left open past midnight moves on.
	const [now, setNow] = createSignal(today())
	const refresh = () => {
		setResults(json.get('daily-results', {}))
		setProgress(json.get('daily-progress', {}))
		setNow(today())
	}
	refresh()
	const saveProgress = (d: number, p: Progress | null) => {
		const all = json.get<Record<number, Progress>>('daily-progress', {})
		if (p) all[d] = p
		else delete all[d]
		setProgress(all)
		json.set('daily-progress', all)
	}
	// Strokes struck on this hole (penalties aren't strokes), and a mid-hole spot to go back to.
	let hits = 0
	let resume: Progress | null = null
	// The start token of a ranked daily round, from the server when the round began.
	let start: string | undefined

	const course = createMemo(() => COURSES[courseIdx()])
	// The course being played, once its holes are in: it can lag course() while they load.
	const [loaded, setLoaded] = createSignal<CourseData | null>(null)
	const hole = createMemo(() => (loaded()?.id === course().id ? loaded()!.holes[holeIdx()] : undefined))
	const total = createMemo(() => sum(card()))
	const played = createMemo(() => card().filter((n) => n != null).length)
	const canMove = () => mode() === 'free' || holed()
	// Show the Slope tip once the ball sits on the green, when reading the break matters.
	const slopeTip = () => !slopeSeen() && !slopeOn() && !rolling() && !holed() && putts() > 0 && aim() == null && onGreen()
	// A free round with holes played. A daily round is saved as it goes.
	const atRisk = () => day() == null && mode() === 'round' && played() > 0 && !finished()
	const guard = (run: () => void) => {
		if (!atRisk()) return run()
		setAsk({ title: 'Leave this round?', body: `You've played ${played()} of ${HOLES} holes on ${course().name}. They won't count.`, run })
	}

	const flash = (n: Note, ms = 2200) => {
		clearTimeout(noteTimer)
		setNote(n)
		if (n && !n.next) noteTimer = window.setTimeout(() => setNote(null), ms)
	}

	function setUp() {
		if (!scene) return
		const c = course()
		const data = loaded()
		const h = hole()
		if (!data || !h) {
			// Nothing on the old hole counts while the course loads.
			scene.lock()
			setPutts(0)
			setHoled(false)
			setRolling(false)
			setMap(null)
			loadCourse(c).then(
				(d) => {
					// Several calls can wait on one load: only the first sets the hole up.
					if (course() !== c || loaded() === d) return
					setLoaded(d)
					setUp()
				},
				() => course() === c && flash({ text: `Couldn't load ${c.name}. Pick it again to retry.`, tone: 'bad', next: true }),
			)
			return
		}
		scene.load(data, h)
		const seed = mode() === 'round' ? hash(`${roundSeed()}-${c.id}-${h.n}`) : Math.floor(Math.random() * 1e9)
		const { pin, ball, distance } = placeHole(h.outline, rng(seed), scene.surface, h.approach)
		scene.place(pin, ball, seed)
		setMap({ hole: h, ground: scene.ground, pin, start: ball })
		setBallAt(ball)
		setTrail([])
		lastSpot = ball
		setPutts(0)
		setHoled(false)
		setRolling(false)
		setToPin(distance)
		hits = 0
		const back = day() != null && resume?.hole === holeIdx() ? resume : null
		resume = null
		if (back) {
			scene.resume(back.spot, back.hits)
			hits = back.hits
			lastSpot = back.spot
			setBallAt(back.spot)
			setPutts(back.putts)
			setToPin(Math.hypot(back.spot[0] - pin[0], back.spot[1] - pin[1]))
			flash({ text: `Hole ${h.n}: back where you left off, ${back.putts} ${back.putts === 1 ? 'shot' : 'shots'} played`, tone: 'info' }, 3200)
			// A shot that was still rolling plays out again, to the same finish.
			if (back.shot) scene.hit(back.shot)
			return
		}
		flash({ text: `Hole ${h.n}${h.name ? ` · ${h.name}` : ''} — ${yd(distance)} from the ${scene.lieAt(ball)}`, tone: 'info' }, 3200)
	}

	function startRound(idx: number, seed: number, d: number | null, start = Array<number | null>(HOLES).fill(null)) {
		setCourseIdx(idx)
		store.set('putting-course', COURSES[idx].id)
		setDay(d)
		setMode('round')
		setCard(start)
		setRoundSeed(seed)
		setFinished(false)
		setDoneOpen(false)
		setPostError('')
		setHoleIdx(Math.max(0, start.findIndex((n) => n == null)))
		setUp()
	}
	const newRound = (idx = courseIdx()) => startRound(idx, Math.floor(Math.random() * 1e9), null)

	/** Play a day: carry on from where it was left, or start it. Only the first round finished on the day itself is ranked. */
	function playDay(d: number) {
		refresh()
		const saved = progress()[d]
		setRanked(d === today() && !results()[d])
		resume = saved ?? null
		start = saved?.start
		if (ranked() && !start) startFor(d).then((t) => day() === d && (start ??= t))
		startRound(courseOfDay(d), daySeed(d), d, saved?.card)
	}

	// Save the daily round as it stands: with the ball at rest, or with the shot just struck from lastSpot.
	function keep(shot?: Shot) {
		const d = day()
		if (d == null || mode() !== 'round' || finished()) return
		// No start token yet (offline when the round began): ask again.
		if (ranked() && !start) startFor(d).then((t) => day() === d && (start ??= t))
		saveProgress(d, { card: card(), hole: holeIdx(), putts: putts(), spot: lastSpot, hits, shot, start })
	}
	function finishDay(d: number) {
		saveProgress(d, null)
		const all = json.get<Record<number, DayResult>>('daily-results', {})
		// Ranked only if it's the day's first finished round, started and finished on the day.
		setRanked(!all[d] && ranked() && d === today())
		if (!all[d]) all[d] = { card: card() as number[], ranked: ranked(), start: ranked() ? start : undefined }
		setResults(all)
		json.set('daily-results', all)
	}

	function goHole(i: number) {
		if (i < 0 || i >= HOLES) return
		if (mode() === 'round') {
			if (!holed() || i !== holeIdx() + 1) return
		}
		setHoleIdx(i)
		setUp()
	}

	function record(n: number) {
		setHoled(true)
		if (mode() !== 'round') return
		setCard((c) => c.map((v, i) => (i === holeIdx() ? n : v)))
		if (holeIdx() === HOLES - 1) {
			// Saved before the dialog opens: opening it posts the round.
			const d = day()
			if (d != null) finishDay(d)
			setFinished(true)
			setDoneOpen(true)
		} else keep()
	}

	onMount(() => {
		scene = new GreenScene(host, {
			onLand: playLand,
			onStroke: (chip, shot) => {
				// Saved before it counts: on resume the shot is struck again, which counts it.
				keep(shot)
				hits++
				if (chip) playChip()
				else playHit()
				setPutts((p) => p + 1)
				setRolling(true)
				setNote(null)
				setTrail((t) => [...t, [scene!.ballPos]])
			},
			onMove: (p) => {
				extend(p)
				setBallAt(p)
			},
			onAim: setAim,
			onRest: (state, at) => {
				// The final spot before rolling ends, so the lie is never read from a mid-air or lost-ball point.
				setBallAt(state === 'lost' ? lastSpot : at)
				setRolling(false)
				extend(at)
				const n = putts()
				if (state === 'holed') {
					playHole()
					setBallAt(at)
					const words = ['', 'Chipped in!', 'Up and down!', 'Three shots', 'Four shots']
					flash({ text: words[n] || `${n} shots`, tone: n < PAR ? 'good' : 'info', next: true })
					record(n)
					return
				}
				if (state === 'lost') {
					// Penalty: one more on the card, replay from where it was struck.
					setPutts((p) => p + 1)
					scene!.setBall(lastSpot)
					flash({ text: scene!.lieAt(at) === 'water' ? 'In the water. +1, replay' : 'Off the green. +1, replay', tone: 'bad' })
				} else {
					lastSpot = at
					const lie = scene!.lieAt(at)
					if (lie === 'bunker') flash({ text: 'In the bunker', tone: 'bad' })
					else if (lie !== 'green') flash({ text: `On the ${lie}`, tone: 'info' })
				}
				const [px, py] = scene!.pinPos
				const [x, y] = state === 'lost' ? lastSpot : at
				setToPin(Math.hypot(x - px, y - py))
				setBallAt([x, y])
				keep()
				if (putts() >= MAX_STROKES) {
					scene!.lock()
					flash({ text: `Picked up: ${MAX_STROKES}`, tone: 'bad', next: true })
					record(MAX_STROKES)
				}
			},
		})
		setUp()

		const handleKeydown = (e: KeyboardEvent) => {
			// Open dialogs keep their own keys; Escape closes them natively.
			if ((e.target as HTMLElement).closest('input, select, textarea') || document.querySelector('dialog[open]')) return
			if (e.key === '[') goHole(holeIdx() - 1)
			else if (e.key === ']' || (e.key === 'Enter' && holed())) next()
			else if (e.key === 't' || e.key === 'T') toggleTop()
			else if (e.key === 'g' || e.key === 'G') toggleSlope()
			else if ((e.key === 'v' || e.key === 'V') && slopeOn() && onGreen()) toggleSlopeStyle()
			else if ((e.key === 'n' || e.key === 'N') && mode() === 'free') setUp()
			else if (e.key === '?' || e.key === 'h' || e.key === 'H') setHelp(!help())
			else if ((e.key === 'f' || e.key === 'F') && canFull) toggleFull()
		}
		addEventListener('keydown', handleKeydown)
		const handleFullscreenChange = () => setFull(Boolean(doc.fullscreenElement || doc.webkitFullscreenElement))
		document.addEventListener('fullscreenchange', handleFullscreenChange)
		document.addEventListener('webkitfullscreenchange', handleFullscreenChange)
		onCleanup(() => {
			removeEventListener('keydown', handleKeydown)
			document.removeEventListener('fullscreenchange', handleFullscreenChange)
			document.removeEventListener('webkitfullscreenchange', handleFullscreenChange)
		})
	})
	onCleanup(() => scene?.dispose())

	const toggleTop = () => {
		setTop(!top())
		scene?.setTop(top())
	}
	const toggleSlope = () => {
		seeSlope()
		setSlopeOn(!slopeOn())
	}
	const toggleSlopeStyle = () => {
		setSlopeStyle(slopeStyle() === 'arrows' ? 'contours' : 'arrows')
		store.set('putting-slope-style', slopeStyle())
	}
	// Off the green: how far the pin sits above (+) or below (-) the ball, in feet.
	const rise = createMemo(() => {
		const at = ballAt()
		if (rolling() || onGreen() || !map()) return 0
		const [px, py] = scene!.pinPos
		return Math.round((scene!.surface.height(px, py) - scene!.surface.height(at[0], at[1])) * 3.28084)
	})
	createEffect(() => {
		const on = slopeOn()
		const style = onGreen() ? slopeStyle() : 'contours'
		scene?.setSlope(on, style)
	})
	const next = () => {
		if (finished()) return
		if (holeIdx() < HOLES - 1) goHole(holeIdx() + 1)
		else if (mode() === 'free') {
			setHoleIdx(0)
			setUp()
		}
	}

	// --- daily board --------------------------------------------------------
	const startFor = (d: number) =>
		fetch('/api/daily/start', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ day: d }) })
			.then((r) => (r.ok ? r.json() : {}))
			.then((b: { start?: string }) => b.start)
			.catch(() => undefined)

	/** Post ranked rounds not yet on the board: when a round ends, and once the player has a name. One run at a time. */
	let posting: Promise<void> | undefined
	let again = false
	function postPending() {
		// A call during a run (a new player, say) runs it once more after.
		if (posting) {
			again = true
			return posting
		}
		posting = (async () => {
			do {
				again = false
				await postAll()
			} while (again)
		})().finally(() => (posting = undefined))
		return posting
	}
	async function postAll() {
		const p = player()
		if (!p) return
		for (const [key, r] of Object.entries(results())) {
			const d = Number(key)
			// A day over everywhere: the board won't take it.
			if (!r.ranked || r.posted || !todaySomewhere(SCHEDULE, d)) continue
			setPostError('')
			try {
				const res = await fetch('/api/daily', {
					method: 'POST',
					headers: { authorization: `Bearer ${p.token}`, 'content-type': 'application/json' },
					body: JSON.stringify({ day: d, holes: r.card, start: r.start, version: RULES_VERSION }),
				})
				if (res.status === 401) return lostToken(p.token)
				// On the board, or refused for good (a round from another device got there first, the day is over): stop trying.
				// Not on 429: too many tries just means later.
				if (res.ok || (res.status < 500 && res.status !== 429)) markPosted(d)
				if (!res.ok) throw new Error(((await res.json().catch(() => null)) as { error?: string } | null)?.error)
			} catch (error) {
				if (d === day()) setPostError(error instanceof TypeError ? "Couldn't reach the server. It tries again next time you open the game." : (error as Error).message || "Couldn't save the round. Try again later.")
			}
		}
	}
	function markPosted(d: number) {
		const all = json.get<Record<number, DayResult>>('daily-results', {})
		if (all[d]) all[d].posted = true
		setResults(all)
		json.set('daily-results', all)
	}

	let boardLoad: AbortController | undefined
	async function loadDayBoard(d: number) {
		boardLoad?.abort()
		boardLoad = new AbortController()
		setBoard(null)
		setBoardError(false)
		// A ranked round asks for its place; an unranked one, where it would have placed.
		const q = ranked() ? '' : `&strokes=${total()}`
		const token = ranked() ? player()?.token : undefined
		try {
			const r = await fetch(`/api/daily?day=${d}${q}`, { signal: boardLoad.signal, headers: token ? { authorization: `Bearer ${token}` } : {} })
			if (!r.ok) throw new Error()
			if (d === day()) setBoard((await r.json()) as DayBoard)
		} catch (error) {
			if (error instanceof DOMException && error.name === 'AbortError') return
			if (d === day()) setBoardError(true)
		}
	}
	// Post what's waiting when the game opens, a daily round ends, or the player picks a name; then show the day's board.
	async function sync() {
		await postPending()
		const d = day()
		if (doneOpen() && d != null && finished()) loadDayBoard(d)
	}
	createEffect(on(player, sync))
	createEffect(on(doneOpen, (open) => open && sync()))
	createEffect(on([menu, pick], ([m, p]) => (m || p) && refresh()))
	// A start screen left open past midnight moves on to the new day.
	const dayTimer = setInterval(() => setNow(today()), 60_000)
	onCleanup(() => clearInterval(dayTimer))

	const Board = () => (
		<Show when={!boardError()} fallback={<p class="pg-error">Couldn't load the board. Try again later.</p>}>
			<Show when={board()} fallback={<p class="pg-muted">Loading the board…</p>}>
				{(b) => (
					<>
						<p>
							<Show when={b().me} fallback={b().would ? `Your ${total()} would place ${b().would} of ${b().field + 1}.` : `${b().field} ${b().field === 1 ? 'round' : 'rounds'} so far.`}>
								{(me) => (
									<>
										You're <strong>{ordinal(me().place)}</strong> of {b().field}.
									</>
								)}
							</Show>
						</p>
						<Show when={b().scores.length} fallback={<p class="pg-muted">No rounds yet. Be the first.</p>}>
							<ol class="pg-board">
								<For each={b().scores}>
									{(s) => (
										<li classList={{ 'is-me': s.name === player()?.name }}>
											<span class="pg-board-name">{s.name}</span>
											<span class="pg-muted">{s.country ?? ''}</span>
											<strong>{s.strokes}</strong>
										</li>
									)}
								</For>
							</ol>
						</Show>
					</>
				)}
			</Show>
		</Show>
	)

	const Card = () => (
		<div class="pg-card" role="table" aria-label="Scorecard">
			<For each={[0, 9]}>
				{(start) => (
					<div class="pg-card-row" role="row">
						<For each={card().slice(start, start + 9)}>
							{(n, i) => (
								<div role="cell" class="pg-card-cell" classList={{ 'is-good': n != null && n < PAR, 'is-bad': n != null && n > PAR, 'is-now': start + i() === holeIdx() && mode() === 'round' }}>
									<small>{start + i() + 1}</small>
									<span>{n ?? '·'}</span>
								</div>
							)}
						</For>
					</div>
				)}
			</For>
		</div>
	)

	// A day to play: its number, course and how far you got.
	const DayButton = (props: { d: number; big?: boolean; onPick: () => void }) => {
		const c = COURSES[courseOfDay(props.d)]
		const status = () => {
			const r = results()[props.d]
			if (r) return `${sum(r.card)} (${parText(sum(r.card), HOLES)})${props.big ? ' · Replay' : ''}`
			const p = progress()[props.d]
			if (p) return `Hole ${p.card.filter((n) => n != null).length + 1} of ${HOLES}`
			return props.big ? 'Play' : ''
		}
		return (
			<button class="pg-course-btn" classList={{ 'is-on': day() === props.d, 'pg-today': props.big }} type="button" onClick={() => guard(() => { playDay(props.d); props.onPick() })}>
				<strong>
					#{props.d}
					{props.big ? ` · ${c.name}` : ''}
				</strong>
				<span class="pg-muted">{props.big ? tagline(c) : c.name}</span>
				<span>{status()}</span>
			</button>
		)
	}
	// Today, past days and free play: the start screen and the menu both offer them.
	const Play = (props: { onPick: () => void }) => {
		// ponytail: the last 28 days; page back further when a calendar needs it
		const past = createMemo(() => Array.from({ length: Math.max(0, Math.min(28, now() - 1)) }, (_, i) => now() - 1 - i).filter((d) => courseOfDay(d) >= 0))
		const [find, setFind] = createSignal('')
		const groups = createMemo(() => {
			const words = find().toLowerCase().split(/\s+/).filter(Boolean)
			const out = new Map<string, CourseInfo[]>()
			for (const c of byCountry) if (words.every((w) => findText(c).includes(w))) out.set(c.country, [...(out.get(c.country) ?? []), c])
			return [...out]
		})
		return (
			<>
				<h2>Today</h2>
				<Show when={now() >= 1 && courseOfDay(now()) >= 0} fallback={<p class="pg-muted">{now() < 1 ? `The daily game starts on ${launchDate()}.` : 'No daily game today.'}</p>}>
					<DayButton d={now()} big onPick={props.onPick} />
					<p class="pg-muted">The same course and pins for everyone. Only your first round counts, and it's saved as you go.</p>
				</Show>
				<Show when={past().length}>
					<h2>Past days</h2>
					<div class="pg-days">
						<For each={past()}>{(d) => <DayButton d={d} onPick={props.onPick} />}</For>
					</div>
				</Show>
				<h2>Free play</h2>
				<p class="pg-muted">Any course, a new 18-hole round with new pins.</p>
				<input class="zui-input pg-find" type="search" placeholder="Find a course, country or tag" aria-label="Find a course" value={find()} onInput={(e) => setFind(e.currentTarget.value)} />
				<For each={groups()} fallback={<p class="pg-muted" role="status">No course matches “{find().trim()}”.</p>}>
					{([country, list]) => (
						<>
							<h3 class="pg-country pg-muted">{country}</h3>
							<div class="pg-courses">
								<For each={list}>
									{(c) => (
										<button class="pg-course-btn" classList={{ 'is-on': day() == null && mode() === 'round' && c === course() }} type="button" onClick={() => guard(() => { setFind(''); newRound(COURSES.indexOf(c)); props.onPick() })}>
											<strong>{c.name}</strong>
											<span class="pg-muted">{tagline(c)}</span>
										</button>
									)}
								</For>
							</div>
						</>
					)}
				</For>
			</>
		)
	}

	return (
		<div class="pg" ref={root}>
			<div class="pg-canvas" ref={host} />

			<div class="pg-hud pg-hud-top">
				<div class="pg-panel pg-info">
					<button class="pg-info-open" type="button" onClick={() => setMenu(true)} aria-label="Scorecard and courses">
						<span class="pg-course">
							<Show when={day()} fallback={<>{course().name} <span class="pg-muted">· {tagline(course())}</span></>}>
								{(d) => <>Short Game #{d()} <span class="pg-muted">· {course().name}</span></>}
							</Show>
						</span>
						<strong class="pg-hole">
							Hole {holeIdx() + 1}
							<Show when={hole()?.name}> · {hole()?.name}</Show>
						</strong>
					</button>
					<span class="pg-muted">
						Par {PAR} · {yd(toPin())} to the pin ·{' '}
						<Show when={rise() !== 0}>
							{Math.abs(rise())} ft {rise() > 0 ? 'up' : 'down'} ·{' '}
						</Show>
						<button class="pg-stimp" type="button" popovertarget="pg-stimp-info" style={{ 'anchor-name': '--pg-stimp-info' }}>
							stimp {course().stimp} <i class="ph ph-info" aria-hidden="true" />
						</button>
					</span>
					<Popover id="pg-stimp-info" class="pg-stimp-info">
						<strong>Stimp {course().stimp}</strong>
						<p>The stimp reading is a gauge of how fast the greens are: the higher it is, the faster the ball rolls.</p>
						<ul>
							<li>8–10: a typical club course</li>
							<li>11–12: a tour event</li>
							<li>13–14: Augusta in Masters week</li>
						</ul>
					</Popover>
				</div>
				<div class="pg-panel pg-score" aria-live="polite">
					<span class="pg-big">{putts()}</span>
					<span class="pg-muted">{putts() === 1 ? 'shot' : 'shots'}</span>
					<Show when={mode() === 'round'}>
						<span class="pg-round">
							Round {total()} <span class="pg-muted">({parText(total(), played())})</span>
						</span>
						<Show when={day() != null && !ranked()}>
							<span class="pg-muted">Unranked</span>
						</Show>
					</Show>
					<Show when={mode() === 'free'}>
						<span class="pg-round pg-muted">Free play</span>
					</Show>
					<Show when={finished() && !doneOpen()}>
						<button class="zui-button zui-button-size-xs zui-button-color-accent" type="button" onClick={() => setDoneOpen(true)}>
							Results
						</button>
					</Show>
				</div>
				<Show when={map()}>{(m) => <Minimap hole={m().hole} ground={m().ground} pin={m().pin} start={m().start} ball={ballAt()} trail={trail()} />}</Show>
			</div>

			<Show when={note()}>
				<div class="pg-note" classList={{ [`is-${note()!.tone}`]: true }} role="status">
					<span>{note()!.text}</span>
					<Show when={note()!.next && !finished()}>
						<button class="zui-button zui-button-color-accent zui-button-size-sm" type="button" onClick={next}>
							Next hole <i class="ph ph-arrow-right" aria-hidden="true" />
						</button>
					</Show>
				</div>
			</Show>

			<Show when={putts() === 0 && !rolling() && !note() && aim() == null}>
				<p class="pg-hint">{TOUCH ? 'Drag anywhere and pull back to pitch it on · two fingers to look around' : 'Drag anywhere and pull back to pitch it on · right-drag to look around'}</p>
			</Show>

			<div class="pg-hud pg-hud-bottom">
				<div class="pg-panel pg-nav">
					<button class="zui-button zui-button-variant-ghost zui-button-icon" type="button" disabled={!canMove() || holeIdx() === 0 || mode() === 'round'} onClick={() => goHole(holeIdx() - 1)} aria-label="Previous hole">
						<i class="ph ph-caret-left" aria-hidden="true" />
					</button>
					<span class="pg-nav-label">
						{holeIdx() + 1}/{HOLES}
					</span>
					<button class="zui-button zui-button-variant-ghost zui-button-icon" type="button" disabled={!canMove() || (mode() === 'round' && holeIdx() === HOLES - 1)} onClick={next} aria-label="Next hole">
						<i class="ph ph-caret-right" aria-hidden="true" />
					</button>
				</div>
				<div class="pg-panel pg-tools">
					<button class="zui-button zui-button-variant-ghost" classList={{ 'is-on': top() }} type="button" onClick={toggleTop} aria-pressed={top()} title="Top view (T)">
						<i class="ph ph-arrow-line-down" aria-hidden="true" />
						<span>Top</span>
					</button>
					<button class="zui-button zui-button-variant-ghost" type="button" onClick={() => (top() ? toggleTop() : scene?.recenter())} title="Recenter on the ball (R)">
						<i class="ph ph-crosshair" aria-hidden="true" />
						<span>Recenter</span>
					</button>
					<div class="pg-tip-anchor">
						<button class="zui-button zui-button-variant-ghost" classList={{ 'is-on': slopeOn(), 'is-tipped': slopeTip() }} type="button" onClick={toggleSlope} aria-pressed={slopeOn()} title="Slope (G)">
							<i class="ph ph-arrows-down-up" aria-hidden="true" />
							<span>Slope</span>
						</button>
						<Show when={slopeTip()}>
							<div class="pg-tip" role="status">
								<span>Try Slope to see which way the green breaks</span>
								<button class="pg-tip-close" type="button" onClick={seeSlope} aria-label="Dismiss tip">
									<i class="ph ph-x" aria-hidden="true" />
								</button>
							</div>
						</Show>
					</div>
					<Show when={slopeOn() && onGreen()}>
						<button
							class="zui-button zui-button-variant-ghost"
							type="button"
							onClick={toggleSlopeStyle}
							aria-label={`Slope shows ${slopeStyle() === 'arrows' ? 'arrows' : 'contour lines'}. Switch to ${slopeStyle() === 'arrows' ? 'contour lines' : 'arrows'} (V)`}
							title="Arrows or contour lines (V)"
						>
							<i class={`ph ${slopeStyle() === 'arrows' ? 'ph-arrow-down-right' : 'ph-wave-sine'}`} aria-hidden="true" />
							<span>{slopeStyle() === 'arrows' ? 'Arrows' : 'Lines'}</span>
						</button>
					</Show>
					<Show when={mode() === 'free'}>
						<button class="zui-button zui-button-variant-ghost" type="button" onClick={setUp} title="New pin and ball (N)">
							<i class="ph ph-shuffle" aria-hidden="true" />
							<span>New</span>
						</button>
					</Show>
					<Show when={canFull}>
						<button class="zui-button zui-button-variant-ghost" type="button" onClick={toggleFull} aria-pressed={full()} title={full() ? 'Exit full screen (F)' : 'Full screen (F)'}>
							<i class={`ph ${full() ? 'ph-corners-in' : 'ph-corners-out'}`} aria-hidden="true" />
							<span>{full() ? 'Exit' : 'Full'}</span>
						</button>
					</Show>
					<button class="zui-button zui-button-variant-ghost" type="button" onClick={() => setHelp(true)} title="How to play (?)">
						<i class="ph ph-question" aria-hidden="true" />
						<span>Help</span>
					</button>
					<button class="zui-button zui-button-variant-ghost" type="button" onClick={() => setMenu(true)} title="Scorecard and courses">
						<i class="ph ph-clipboard-text" aria-hidden="true" />
						<span>Scorecard</span>
					</button>
				</div>
			</div>

			<Dialog open={pick()} onClose={donePick} closedby="closerequest" class="pg-dlg" aria-labelledby="pg-pick-title">
				<DialogHeader>
					<DialogTitle id="pg-pick-title">Where do you want to play?</DialogTitle>
				</DialogHeader>
				<DialogBody>
					<p>
						Pitch and putt on the real greens of top courses, from this year's four majors to Pebble Beach and Pinehurst. The shapes come from OpenStreetMap and the slopes from 1 m LiDAR scans, so
						every break is where it is on the course. Made by <a href="https://zander.wtf">Zander</a>. The code is{' '}
						<a href="https://github.com/mrmartineau/golf.zander.wtf">on GitHub</a>.{' '}
						<a href="/v1">Play the old version</a>.
					</p>
					<p class="pg-muted">Each hole starts off the green: pitch it on, then putt out. Par is 54 for 18 holes. Can you break it?</p>
					<Play onPick={donePick} />
					<p class="pg-pick-tip">
						<i class="ph ph-arrows-down-up" aria-hidden="true" />
						<span>
							<strong>Read the green with Slope.</strong> It draws contour lines: blue is low, red is high{TOUCH ? '' : ' (press G)'}. Aim above
							the hole to allow for the break.
						</span>
					</p>
				</DialogBody>
			</Dialog>

			<Dialog open={help()} onClose={closeHelp} position={side()} class="pg-dlg pg-help" aria-labelledby="pg-help-title">
				<DialogHeader>
					<DialogTitle id="pg-help-title">How to play</DialogTitle>
					<button class="zui-button zui-button-variant-ghost zui-button-icon zui-dialog-close" type="button" onClick={closeHelp} aria-label="Close">
						<i class="ph ph-x" aria-hidden="true" />
					</button>
				</DialogHeader>
				<DialogBody>
					<p>
						Hole out in as few shots as you can. Each hole starts on the fairway or rough short of the green: pitch it on, then putt
						out. Par is three shots a hole, so 54 for a round.
					</p>

					<Accordion>
						<AccordionItem open>
							<AccordionTrigger>Pitching and putting</AccordionTrigger>
							<AccordionContent>
						<ul>
							<li>{TOUCH ? 'Put a finger anywhere' : 'Press the left button anywhere'}, then pull back. The ball goes the opposite way, like a slingshot.</li>
							<li>The further you pull, the harder you hit. The label by your pointer shows how far the ball would go on a flat green, next to the distance to the pin. Off the green, the top of the screen says how far the pin is above or below you.</li>
								<li>Off the green you pitch: the ball carries most of the way, hops once and stops. Every pitch has its own backspin. A little lets it run on a few yards; a fair amount checks it short, and sometimes draws it back.</li>
							<li>Let go to play the shot. {TOUCH ? 'Slide back to where you started' : 'Press Escape or slide back to where you started'} to cancel.</li>
							<li>Keep putting from where the ball stops until it drops.</li>
						</ul>
							</AccordionContent>
						</AccordionItem>
						<AccordionItem>
							<AccordionTrigger>Reading the green</AccordionTrigger>
							<AccordionContent>
						<ul>
							<li>Greens slope, so the ball curves downhill as it slows. Aim above the hole to allow for it.</li>
							<li>
								<strong>Slope</strong> draws contour lines, like a map. Each line is one height: blue is low, red is high. Lines close together mean a steep slope. On the green you can switch to arrows that point downhill instead. <strong>Top</strong> shows the
								whole green from above.
							</li>
							<li>Augusta's greens are the fastest, Royal Birkdale's the slowest.</li>
						</ul>
							</AccordionContent>
						</AccordionItem>
						<AccordionItem>
							<AccordionTrigger>Penalties</AccordionTrigger>
							<AccordionContent>
						<ul>
							<li>The fringe, rough and bunkers slow the ball hard. You play on from there.</li>
							<li>Out of a bunker the ball goes higher and lands softer.</li>
							<li>In the water, or more than 33 yards off the green: one penalty shot, then you replay from the same spot.</li>
							<li>After 8 shots the ball is picked up and you score 8.</li>
						</ul>
							</AccordionContent>
						</AccordionItem>
						<AccordionItem>
							<AccordionTrigger>Rounds and free play</AccordionTrigger>
							<AccordionContent>
						<ul>
							<li>Today: everyone plays the same course and pins. Only your first round counts. It's saved after every shot, so you can leave and come back.</li>
							<li>Past days: play any earlier day. Those rounds are unranked.</li>
							<li>Free play: pick any course for an 18-hole round with new pins, or jump to any hole to practise.</li>
						</ul>
							</AccordionContent>
						</AccordionItem>
					</Accordion>

					<h3>{TOUCH ? 'Looking around' : 'Controls'}</h3>
					<Show
						when={!TOUCH}
						fallback={
							<ul>
								<li>Drag with two fingers to look around, and pinch to zoom.</li>
							</ul>
						}
					>
						<dl class="pg-keys">
							<dt>Right-drag</dt>
							<dd>Look around</dd>
							<dt>Scroll</dt>
							<dd>Zoom</dd>
							<dt><kbd>←</kbd> <kbd>→</kbd></dt>
							<dd>Step left and right</dd>
							<dt><kbd>↑</kbd> <kbd>↓</kbd></dt>
							<dd>Walk forward and back</dd>
							<dt><kbd>Shift</kbd> + <kbd>↑</kbd> <kbd>↓</kbd></dt>
							<dd>Raise and lower the view</dd>
							<dt><kbd>R</kbd></dt>
							<dd>Back behind the ball</dd>
							<dt><kbd>T</kbd></dt>
							<dd>Top view</dd>
							<dt><kbd>G</kbd></dt>
							<dd>Slope</dd>
							<dt><kbd>V</kbd></dt>
							<dd>Arrows or contour lines, on the green</dd>
							<dt><kbd>[</kbd> <kbd>]</kbd></dt>
							<dd>Previous and next hole</dd>
							<dt><kbd>Enter</kbd></dt>
							<dd>Next hole after holing out</dd>
							<dt><kbd>N</kbd></dt>
							<dd>New ball position (free play)</dd>
							<dt><kbd>F</kbd></dt>
							<dd>Full screen</dd>
							<dt><kbd>?</kbd></dt>
							<dd>This help</dd>
						</dl>
					</Show>
					<p class="pg-muted">
						Green shapes, bunkers and trees are real. The slopes come from LiDAR surveys.
					</p>
				</DialogBody>
				<DialogFooter>
					<button class="zui-button zui-button-color-accent" type="button" onClick={closeHelp}>
						Let's play
					</button>
				</DialogFooter>
			</Dialog>

			<Dialog open={menu()} onClose={() => setMenu(false)} position={side()} class="pg-dlg" aria-labelledby="pg-menu-title">
				<DialogHeader>
					<DialogTitle id="pg-menu-title">Scorecard and courses</DialogTitle>
					<button class="zui-button zui-button-variant-ghost zui-button-icon zui-dialog-close" type="button" onClick={() => setMenu(false)} aria-label="Close">
						<i class="ph ph-x" aria-hidden="true" />
					</button>
				</DialogHeader>
				<DialogBody>
					<Show when={mode() === 'round'}>
						<h2>This round</h2>
						<Card />
					</Show>

					<Play onPick={() => setMenu(false)} />

					<h2>Practice</h2>
					<p class="pg-muted">Jump to any hole on {course().name}. Scores aren't kept.</p>
					<div class="pg-holes">
						<For each={hole() ? loaded()!.holes : []}>
							{(h, i) => (
								<button class="pg-hole-btn" classList={{ 'is-on': mode() === 'free' && i() === holeIdx() }} type="button" title={h.name} onClick={() => guard(() => { setDay(null); setMode('free'); setFinished(false); setDoneOpen(false); setHoleIdx(i()); setUp(); setMenu(false) })}>
									{h.n}
								</button>
							)}
						</For>
					</div>

					<h2>Player</h2>
					<PlayerPanel visitor={visitorId()} />

					<p class="pg-credit pg-muted">
						Green shapes, bunkers and trees © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors.{' '}
						{SLOPES[course().lidar]?.()}
					</p>
				</DialogBody>
			</Dialog>

			<Dialog open={doneOpen()} onClose={() => setDoneOpen(false)} closedby="closerequest" class="pg-dlg" aria-labelledby="pg-done-title">
				<DialogHeader>
					<DialogTitle id="pg-done-title">
						{day() ? `Short Game #${day()} · ` : ''}
						{course().name}: {total()} shots <span class="pg-muted">({parText(total(), played())})</span>
					</DialogTitle>
					<button class="zui-button zui-button-variant-ghost zui-button-icon zui-dialog-close" type="button" onClick={() => setDoneOpen(false)} aria-label="Close">
						<i class="ph ph-x" aria-hidden="true" />
					</button>
				</DialogHeader>
				<DialogBody>
					<Card />
					<Show when={day() != null}>
						<p>{ranked() ? "That's your round for today." : 'Unranked: only the first round finished on the day counts.'}</p>
						<Show when={ranked() && !player()}>
							<p>Pick a name to put it on today's board.</p>
						</Show>
						<PlayerPanel visitor={visitorId()} />
						<Show when={postError()}>
							<p class="pg-error">{postError()}</p>
						</Show>
						<h2>Short Game #{day()} board</h2>
						<Board />
					</Show>
				</DialogBody>
				<DialogFooter>
					<button class="zui-button zui-button-variant-outline" type="button" onClick={() => { setDoneOpen(false); setMenu(true) }}>
						{day() ? 'Past days' : 'Another course'}
					</button>
					<button class="zui-button" type="button" onClick={() => guard(() => { const d = day(); if (d) playDay(d); else newRound() })}>
						{day() ? 'Play it again, unranked' : `Play ${course().name} again`}
					</button>
				</DialogFooter>
			</Dialog>

			<Dialog
				open={ask() != null}
				onClose={() => setAsk(null)}
				closedby="closerequest"
				role="alertdialog"
				class="pg-dlg pg-ask"
				aria-labelledby="pg-ask-title"
				aria-describedby="pg-ask-body"
			>
				<DialogHeader>
					<DialogTitle id="pg-ask-title">{ask()?.title}</DialogTitle>
					<DialogDescription id="pg-ask-body">{ask()?.body}</DialogDescription>
				</DialogHeader>
				<DialogFooter>
					<button class="zui-button zui-button-variant-outline" type="button" onClick={() => setAsk(null)}>
						Keep playing
					</button>
					<button
						class="zui-button zui-button-color-destructive"
						type="button"
						onClick={() => {
							const run = ask()?.run
							setAsk(null)
							run?.()
						}}
					>
						Leave round
					</button>
				</DialogFooter>
			</Dialog>
		</div>
	)
}
