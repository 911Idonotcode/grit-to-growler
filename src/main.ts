import './style.css'
import {
  ACTIVITIES, AGES, DRINKS, GOALS, INTENTIONS, LEVELS, SEXES, WEEKLY_DRINKS,
  type DrinkLog, type Intensity, type Profile, type State, type Workout,
  activityById, addDays, balanceLabel, costOf, drinkById, emptyState, estimateKcal, load,
  recommendRatio, save, setUser, streak, tabFor, uid, weekStart, wipe,
} from './data'
import { initSession, signIn, signOut, type Session } from './auth'
import { demoBackend, emptyRoster, isAdminHandle, realBackend, type Backend } from './social'
import { boardHTML, nicknameInfo, saveNickname, captureInvite, closeSheet, initSocial, maybeAcceptInvite, mountBoard, openAdmin, pendingInviteTeam, syncWeeks } from './board'
import { attachHandleTypeahead } from './typeahead'
import { pastWeeksChart, weekProgressChart } from './charts'
import { HOST_HANDLE } from './config'

const app = document.getElementById('app')!
const esc = (s: unknown) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const fmt = (n: number) => n.toLocaleString()

// ---------------------------------------------------------------- art

let clipN = 0
const BOTTLE = 'M15 12 h10 v16 c0 5 9 9 9 19 v44 q0 5 -5 5 h-18 q-5 0 -5 -5 v-44 c0 -10 9 -14 9 -19 z'
/** A beer bottle: amber glass, filled to `fill` (0..1). `over` outlines it in red (drank more than earned). */
function bottleSVG(fill: number, opts: { over?: boolean } = {}): string {
  const id = `b${++clipN}`
  const f = Math.max(0, Math.min(1, fill))
  const top = 96 - f * 80
  const outline = opts.over ? '#e0614a' : 'rgba(251,239,220,0.85)'
  const empty = f < 0.05
  const full = f >= 0.98 // only a full bottle gets its label and cap; a partial one shows how far it's filled
  return `<svg viewBox="0 0 40 100" aria-hidden="true">
    <defs><clipPath id="${id}"><path d="${BOTTLE}"/></clipPath>
    <linearGradient id="${id}g" x1="0" x2="1"><stop offset="0" stop-color="#6b3410"/><stop offset=".45" stop-color="#a65a1b"/><stop offset="1" stop-color="#5a2b0d"/></linearGradient></defs>
    <path d="${BOTTLE}" fill="${empty ? 'rgba(251,239,220,0.12)' : 'rgba(120,60,20,0.45)'}"/>
    <g clip-path="url(#${id})">
      <rect x="0" y="${top}" width="40" height="${100 - top}" fill="url(#${id}g)"/>
      ${!full ? '' : `<rect x="6" y="58" width="28" height="22" rx="2" fill="#fbefdc"/><path d="M12 66 h16 M14 71 h12" stroke="#c9731d" stroke-width="2.5" stroke-linecap="round"/>`}
      <rect x="10" y="44" width="3" height="46" rx="1.5" fill="rgba(255,255,255,0.3)"/>
    </g>
    <path d="${BOTTLE}" fill="none" stroke="${outline}" stroke-width="2" stroke-linejoin="round"/>
    ${!full ? '' : '<rect x="13.5" y="6" width="13" height="7" rx="2" fill="#f4a23c" stroke="#b8701c" stroke-width="1"/>'}
  </svg>`
}

const BEERISH = ['beer', 'ipa', 'light', 'stout', 'growler']
/** "3 bottles of beer", "1 bottle of beer", "no more bottles of beer" (or the chosen drink's name). */
function onTheWall(n: number, drinkId: string) {
  const d = drinkById(drinkId)
  const what = BEERISH.includes(d.id)
    ? n === 1 ? 'bottle of beer' : 'bottles of beer'
    : (n === 1 ? d.name : d.plural).toLowerCase()
  return `${n === 0 ? 'No more' : n} ${what}`
}

const FLAME_PATH =
  'M50 4 C57 22 72 30 74 47 C79 41 81 34 80 27 C93 44 97 63 90 80 C83 97 67 107 50 107 C30 107 13 95 9 77 C5 59 15 46 24 37 C24 46 28 52 34 55 C30 37 40 21 50 4 Z'
const flameSVG = (color = '#f4a23c') =>
  `<svg viewBox="0 0 100 110" aria-hidden="true"><path d="${FLAME_PATH}" fill="${color}"/></svg>`

const growlerSVG = `<svg viewBox="0 0 40 52" aria-hidden="true">
  <rect x="13" y="1" width="12" height="6" rx="2" fill="#fbefdc"/>
  <path d="M14 7 h10 v6 c8 3 12 9 12 17 v16 c0 3-2 5-5 5 H9 c-3 0-5-2-5-5 V30 c0-8 4-14 10-17 Z" fill="#c9731d"/>
  <path d="M8 30 h24 v14 H8 Z" fill="#fbefdc"/>
  <path d="M24 9 c8 0 14 4 14 11 c0 5-3 8-7 9" fill="none" stroke="#c9731d" stroke-width="3"/>
</svg>`

function confetti() {
  const box = document.createElement('div')
  box.className = 'confetti'
  const bits = ['🍺', '🍺', '🔥', '✨', '🍺']
  for (let i = 0; i < 46; i++) {
    const s = document.createElement('span')
    s.textContent = bits[i % bits.length]
    s.style.left = `${Math.random() * 100}%`
    s.style.animationDuration = `${2.4 + Math.random() * 2.6}s`
    s.style.animationDelay = `${Math.random() * 1.2}s`
    s.style.fontSize = `${14 + Math.random() * 20}px`
    box.appendChild(s)
  }
  document.body.appendChild(box)
  window.setTimeout(() => box.remove(), 6500)
}

// ---------------------------------------------------------------- timers (cleared on every screen change)

let timers: number[] = []
const later = (fn: () => void, ms: number) => timers.push(window.setTimeout(fn, ms))
const clearTimers = () => { timers.forEach(clearTimeout); timers = [] }

// ---------------------------------------------------------------- state

let state: State = emptyState()
let be: Backend | null = null
let session: Session | null = null
const isDemo = new URLSearchParams(location.search).has('demo')
let signinError = ''

type Draft = Omit<Profile, 'ratio'> & {
  ratio: number
  lastWeek: Record<string, { minutes: string; kcal: string }>
  enjoyed: number
}
const newDraft = (): Draft => ({
  goals: [], drink: '', level: '', activities: [], sex: '', age: '', weekly: '', intention: '',
  ratio: 2, lastWeek: {}, enjoyed: 0,
})
let draft: Draft = newDraft()

const FLOW = [
  'goals', 'drink', 'level', 'activities', 'sex', 'age', 'weekly', 'intention', 'review',
  'tailor', 'ratio', 'lastweek', 'finding', 'earned', 'enjoyed', 'tab', 'streak', 'share',
] as const
type Step = (typeof FLOW)[number]
const AUTO: Step[] = ['tailor', 'finding']

let screen: 'loading' | 'welcome' | 'signin' | 'home' | 'board' | Step = 'loading'

/** A throwaway State built from the sign-up answers, so the "last week" screens use the same math as the app. */
function draftState(): State {
  const now = new Date()
  const lw = addDays(weekStart(now), -7 + 2) // last Wednesday
  lw.setHours(12)
  const workouts: Workout[] = []
  for (const [activity, v] of Object.entries(draft.lastWeek)) {
    const minutes = Number(v.minutes) || 0
    const kcal = Number(v.kcal) || (minutes ? estimateKcal(activity, minutes, 'moderate') : 0)
    if (kcal > 0) workouts.push({ id: uid(), at: lw.toISOString(), activity, minutes, kcal })
  }
  const drinks: DrinkLog[] = draft.enjoyed
    ? [{ id: uid(), at: lw.toISOString(), drink: draft.drink, count: draft.enjoyed }]
    : []
  const { lastWeek: _l, enjoyed: _e, ...profile } = draft
  return { version: 1, profile: profile as Profile, workouts, drinks, onboardedAt: now.toISOString() }
}

// ---------------------------------------------------------------- navigation

function go(to: typeof screen) {
  clearTimers()
  document.querySelectorAll('.confetti').forEach((c) => c.remove())
  screen = to
  render()
  window.scrollTo(0, 0)
}
function nextStep() {
  const i = FLOW.indexOf(screen as Step)
  if (i === FLOW.length - 1) return finish()
  go(FLOW[i + 1])
}
function prevStep() {
  let i = FLOW.indexOf(screen as Step) - 1
  while (i >= 0 && AUTO.includes(FLOW[i])) i--
  go(i >= 0 ? FLOW[i] : 'welcome')
}
let redoing = false
function finish() {
  const ds = draftState()
  state = redoing
    ? { ...state, profile: ds.profile, workouts: [...state.workouts, ...ds.workouts], drinks: [...state.drinks, ...ds.drinks] }
    : ds
  redoing = false
  save(state)
  draft = newDraft()
  syncWeeks()
  go('home')
}

// ---------------------------------------------------------------- screen pieces

function top(opts: { back?: boolean } = {}) {
  const i = FLOW.indexOf(screen as Step)
  const pct = Math.round(((i + 1) / (FLOW.length + 1)) * 100)
  return `<div class="top">
    ${opts.back !== false && i > 0 ? `<button class="back" data-a="back" aria-label="Back">←</button>` : '<span></span>'}
    <div class="bar" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pct}%"></i></div>
    <span></span>
  </div>`
}

const opt = (o: { id: string; emoji: string; label: string; detail?: string }, on: boolean, action: string) =>
  `<button class="opt${on ? ' on' : ''}" data-a="${action}" data-v="${esc(o.id)}" aria-pressed="${on}">
    <span class="em">${o.emoji}</span><span>${esc(o.label)}${o.detail ? `<small>${esc(o.detail)}</small>` : ''}</span>
  </button>`

function singleChoice(title: string, sub: string, items: { id: string; emoji: string; label: string; detail?: string }[], key: keyof Draft) {
  return `${top()}<section class="screen">
    <h1>${title}</h1>${sub ? `<p class="sub">${sub}</p>` : ''}
    <div class="opts">${items.map((o) => opt(o, draft[key] === o.id, `pick:${String(key)}`)).join('')}</div>
  </section>`
}

/** Bottles standing on a brick wall, 8 to a shelf. */
function bottleWall(full: number, partial: number, emptied = 0, over = 0, tappable = false) {
  const g: string[] = []
  const cap = 24
  for (let i = 0; i < full && g.length < cap; i++)
    g.push(tappable
      ? `<button class="bottle" data-a="sip" aria-label="Take one down">${bottleSVG(1)}</button>`
      : `<span class="bottle">${bottleSVG(1)}</span>`)
  for (let i = 0; i < emptied && g.length < cap; i++) g.push(`<span class="bottle down">${bottleSVG(0)}</span>`)
  for (let i = 0; i < over && g.length < cap; i++) g.push(`<span class="bottle down">${bottleSVG(0, { over: true })}</span>`)
  if (partial > 0 && g.length < cap) g.push(`<span class="bottle">${bottleSVG(partial)}</span>`)
  if (!g.length) g.push(`<span class="bottle down">${bottleSVG(0)}</span>`)
  const shelves: string[] = []
  for (let i = 0; i < g.length; i += 8) shelves.push(`<div class="shelf">${g.slice(i, i + 8).join('')}</div>`)
  return `<div class="wall">${shelves.join('')}</div>`
}

// ---------------------------------------------------------------- screens

function header() {
  return `<div class="home-top">
      <div class="brand">${growlerSVG}<span>Grit to <span class="hl">Growler</span></span></div>
      <div style="display:flex;gap:8px">
        ${be && isAdminHandle(be.handle) || (isDemo && new URLSearchParams(location.search).has('admin')) ? '<button class="admin-btn" data-a="admin">Admin</button>' : ''}
        <button class="icon-btn" data-a="settings" aria-label="Settings">⚙️</button>
      </div>
    </div>
    <div class="seg tabs" role="tablist" style="grid-template-columns:1fr 1fr">
      <button role="tab" aria-selected="${screen === 'home'}" class="${screen === 'home' ? 'on' : ''}" data-a="tab-home">🍺 My Tab</button>
      <button role="tab" aria-selected="${screen === 'board'}" class="${screen === 'board' ? 'on' : ''}" data-a="tab-board">🏆 Leaderboard</button>
    </div>`
}

const SCREENS: Record<string, () => string> = {
  loading: () => `<section class="screen" style="justify-content:center;align-items:center"><span class="spinner big"></span></section>`,

  signin: () => `<section class="screen">
    <div class="top"><button class="back" data-a="to-welcome" aria-label="Back">←</button><span></span><span></span></div>
    <h1>Sign in with <span class="hl">Bluesky</span></h1>
    <p class="sub">Your Bluesky account is how you join teams and show up on leaderboards. No new password.</p>
    <div class="invite-banner" hidden></div>
    <form class="signin" novalidate>
      <div class="field"><label for="handle">Your Bluesky handle</label>
        <input class="input" id="handle" name="handle" placeholder="name.bsky.social" autocapitalize="none" autocorrect="off" spellcheck="false" /></div>
      ${signinError ? `<p class="error">${esc(signinError)}</p>` : ''}
      <button class="cta" type="submit">Continue with Bluesky 🦋</button>
    </form>
    <div class="spacer"></div>
    <p class="disclaimer"><b>What's shared:</b> your first name and last initial (or a nickname you pick), weekly calories burned, workouts and week streak, saved as public records in your own Bluesky account so teammates can see them. <b>Your drinks, burn level and sign-up answers never leave this device.</b> Settings → Delete all my data removes everything.<br><br>No Bluesky account? It's free at <a href="https://bsky.app" target="_blank" rel="noopener">bsky.app</a>.</p>
  </section>`,

  board: () => `<section class="screen">${header()}${boardHTML()}</section>`,

  welcome: () => `<section class="screen" style="justify-content:center">
    <div style="width:120px;height:156px;margin:0 auto 8px">${growlerSVG}</div>
    <h1>Grit to <span class="hl">Growler</span></h1>
    <p class="sub">Sweat first. Sip later.<br>Turn your workouts into pours you've earned.</p>
    <button class="cta" data-a="start" style="margin-top:28px">I'm 21+ · Let's go</button>
    <p class="disclaimer">For adults of legal drinking age. Just for fun and awareness, not medical advice.<br>Sign in with Bluesky to join teams. Your drinks stay on this device.</p>
  </section>`,

  goals: () => `${top()}<section class="screen">
    <h1>What brings you to <span class="hl">Grit to Growler</span>?</h1>
    <p class="sub">Select all that apply</p>
    <div class="opts">${GOALS.map((g) => opt({ ...g }, draft.goals.includes(g.id), 'toggle:goals')).join('')}</div>
    <div class="spacer"></div>
    <button class="cta" data-a="next" ${draft.goals.length ? '' : 'disabled'}>Let's do it</button>
  </section>`,

  drink: () => `${top()}<section class="screen">
    <h1>Which <span class="hl">drink</span> to start with?</h1>
    <p class="sub">Pick one. Switch to IPAs, ciders, cocktails and more any time in settings.</p>
    <div class="grid2">${DRINKS.slice(0, 4).map((d) =>
      `<button class="opt tile${draft.drink === d.id ? ' on' : ''}" data-a="pick:drink" data-v="${d.id}" aria-pressed="${draft.drink === d.id}">
        <span class="em">${d.emoji}</span><span>${esc(d.name)}</span></button>`).join('')}</div>
  </section>`,

  level: () => singleChoice('How <span class="hl">active</span> are you?',
    "This just sets your starting burn level. You can change it later.", LEVELS.map((l) => ({ ...l })), 'level'),

  activities: () => `${top()}<section class="screen">
    <h1>How do you <span class="hl">earn</span> it?</h1>
    <p class="sub">Select all that apply</p>
    <div class="opts">${ACTIVITIES.slice(0, 6).map((a) => opt({ id: a.id, emoji: a.emoji, label: a.name }, draft.activities.includes(a.id), 'toggle:activities')).join('')}</div>
    <div class="spacer"></div>
    <button class="cta" data-a="next" ${draft.activities.length ? '' : 'disabled'}>Continue</button>
  </section>`,

  sex: () => singleChoice('A bit <span class="hl">about you</span>', 'Helps us set a fair starting point.', SEXES, 'sex'),
  age: () => singleChoice('How <span class="hl">old</span> are you?', '', AGES.map((a) => ({ id: a, emoji: '⏳', label: a })), 'age'),
  weekly: () => singleChoice('Drinks in a <span class="hl">typical</span> week?', 'No judgment. Just a starting line.', WEEKLY_DRINKS, 'weekly'),
  intention: () => singleChoice("What's the <span class=\"hl\">plan</span>?", '', INTENTIONS, 'intention'),

  review: () => {
    const rows = [
      LEVELS.find((l) => l.id === draft.level),
      SEXES.find((s) => s.id === draft.sex),
      { emoji: '⏳', label: draft.age },
      WEEKLY_DRINKS.find((w) => w.id === draft.weekly),
      INTENTIONS.find((i) => i.id === draft.intention),
    ]
    return `${top()}<section class="screen">
      <h1>Does this all look <span class="hl">right</span>?</h1>
      <div class="opts" style="margin-top:18px">${rows.map((r) =>
        `<div class="opt"><span class="em">${r?.emoji ?? ''}</span><span>${esc(r?.label ?? '')}</span><span class="ok">✓</span></div>`).join('')}</div>
      <div class="spacer"></div>
      <button class="cta" data-a="next">Looks right</button>
    </section>`
  },

  tailor: () => {
    later(() => document.querySelector('[data-s="1"]')?.classList.add('done'), 900)
    later(() => document.querySelector('[data-s="2"]')?.classList.add('done'), 1900)
    later(() => document.querySelector('[data-s="3"]')?.classList.add('done'), 2900)
    later(() => { draft.ratio = recommendRatio(draft.level, draft.intention); nextStep() }, 3600)
    return `${top({ back: false })}<section class="screen">
      <h1><span class="hl">Tailoring</span> your burn level</h1>
      <div class="meter"><i></i><b>${flameSVG()}</b></div>
      <ul class="steps"><li data-s="1">Analyzing your answers</li><li data-s="2">Creating a burn level</li><li data-s="3">Finding your balance</li></ul>
    </section>`
  },

  ratio: () => {
    const d = drinkById(draft.drink)
    return `${top()}<section class="screen">
      <h1>Here's your burn <span class="hl">level</span></h1>
      <div class="spacer"></div>
      <p class="ratio">${draft.ratio}x</p>
      <p class="sub">At Grit to Growler you work for your pours. Based on your profile, we recommend a ${draft.ratio}x calorie-to-burn ratio: burn about <b>${fmt(Math.round(d.kcal * draft.ratio))} calories</b> to earn one ${esc(d.name.toLowerCase())}.</p>
      <div class="spacer"></div>
      <p class="fine">You can change this in settings</p>
      <button class="cta" data-a="next">Got it 👍</button>
    </section>`
  },

  lastweek: () => {
    const acts = draft.activities.length ? draft.activities : ['other']
    return `${top()}<section class="screen">
      <h1>Let's see what you've <span class="hl">earned</span></h1>
      <p class="sub">What did you do last week? Enter calories from your watch or fitness app, or just the minutes and we'll estimate.</p>
      ${acts.map((id) => {
        const a = activityById(id)
        const v = draft.lastWeek[id] ?? { minutes: '', kcal: '' }
        return `<div class="entry"><h3><span>${a.emoji}</span>${esc(a.name)}</h3>
          <div class="row">
            <div class="field"><label for="m-${id}">Total minutes</label><input class="input" id="m-${id}" inputmode="numeric" pattern="[0-9]*" data-lw="${id}" data-k="minutes" value="${esc(v.minutes)}" placeholder="0"></div>
            <div class="field"><label for="k-${id}">Calories (optional)</label><input class="input" id="k-${id}" inputmode="numeric" pattern="[0-9]*" data-lw="${id}" data-k="kcal" value="${esc(v.kcal)}" placeholder="${v.minutes ? estimateKcal(id, Number(v.minutes) || 0, 'moderate') : '—'}"></div>
          </div></div>`
      }).join('')}
      <div class="spacer"></div>
      <p class="fine">Your data stays on this device. Always.</p>
      <button class="cta" data-a="next">Count it up</button>
      <button class="ghost" data-a="skip-lw">Nothing last week · start fresh</button>
    </section>`
  },

  finding: () => {
    later(nextStep, 2600)
    return `<section class="screen" style="padding-top:60px">
      <h1>Finding Balance…</h1>
      <div class="meter"><i></i><b>${flameSVG()}</b></div>
    </section>`
  },

  earned: () => {
    const s = draftState()
    const t = tabFor(s, addDays(weekStart(new Date()), -7))
    const d = drinkById(draft.drink)
    return `${top()}<section class="screen">
      <h1 style="font-size:34px">Last week,<br>you earned…</h1>
      <p class="big">${t.earned}</p>
      <p class="unit">${esc(t.earned === 1 ? d.name : d.plural)}</p>
      <p class="sub" style="margin-top:6px">From ${fmt(t.kcal)} calories</p>
      <p class="lyric">♪ ${esc(onTheWall(t.earned, draft.drink))} on the wall, ${esc(onTheWall(t.earned, draft.drink).toLowerCase())}… ♪</p>
      ${bottleWall(t.earned, t.progress)}
      ${t.earned === 0 && t.kcal > 0 ? `<p class="fine">${fmt(Math.ceil(costOf(s.profile!) - t.kcal))} more calories would have filled your first one.</p>` : ''}
      <div class="spacer"></div>
      <button class="cta" data-a="next">Next</button>
    </section>`
  },

  enjoyed: () => {
    const t = tabFor(draftState(), addDays(weekStart(new Date()), -7))
    const earnedAll = t.earned // bottles earned before any were taken down
    const fullLeft = Math.max(0, earnedAll - draft.enjoyed)
    const emptied = Math.min(earnedAll, draft.enjoyed)
    const over = Math.max(0, draft.enjoyed - earnedAll)
    return `${top()}<section class="screen">
      <h1 style="font-size:34px">How many did you enjoy?</h1>
      <div class="counter">
        <button data-a="enjoy-" aria-label="One fewer">–</button>
        <p class="big" aria-live="polite">${draft.enjoyed}</p>
        <button data-a="enjoy+" aria-label="One more">+</button>
      </div>
      <p class="unit">Drinks</p>
      <p class="lyric">♪ ${draft.enjoyed ? 'Take one down, pass it around, ' : ''}${esc(onTheWall(fullLeft, draft.drink))} on the wall ♪</p>
      <p class="sub" style="margin:4px 0 0">${fullLeft ? 'Tap a bottle to take one down' : earnedAll ? 'All taken down' : ''}</p>
      ${bottleWall(fullLeft, fullLeft || emptied || over ? 0 : t.progress, emptied, over, true)}
      <div class="spacer"></div>
      <button class="cta" data-a="next">See my balance</button>
    </section>`
  },

  tab: () => {
    const t = tabFor(draftState(), addDays(weekStart(new Date()), -7))
    return `${top()}<section class="screen">
      <h1 style="margin-bottom:0">Your Tab</h1>
      <p class="sub">Last Week</p>
      <p class="big" style="font-size:130px">${t.balance > 0 ? '+' : ''}${t.balance}</p>
      <p class="sub" style="font-size:20px;font-weight:600">${balanceLabel(t.balance)}</p>
      <div class="duo">
        <div><div class="em">🔥</div><span>Earned</span><b>${t.earned}</b></div>
        <div><div class="em">😋</div><span>Enjoyed</span><b>${t.enjoyed}</b></div>
      </div>
      <div class="spacer"></div>
      <button class="cta" data-a="next">Next</button>
    </section>`
  },

  streak: () => {
    const s = draftState()
    const n = streak(s)
    if (n > 0) later(confetti, 150)
    return `${top()}<section class="screen">
      <div class="flame">${flameSVG()}<b>${n}</b></div>
      <h1 style="font-size:32px">${n > 0 ? 'Week <span class="hl">streak</span> started' : 'Fresh <span class="hl">start</span> this week'}</h1>
      <p class="sub">${n > 0 ? 'Earn more than you enjoy each week to keep your streak alive!' : 'Earn more than you enjoy this week to start your streak!'}</p>
      <div class="vs"><span>🔥</span><b>&gt;</b><span>😋</span></div>
      <div class="spacer"></div>
      <button class="cta" data-a="next">Keep it going</button>
    </section>`
  },

  share: () => `${top()}<section class="screen">
    <div style="font-size:44px;text-align:center;letter-spacing:4px">⭐⭐⭐⭐⭐</div>
    <h1>Don't keep <span class="hl">Grit to Growler</span> to yourself</h1>
    <p class="sub">Help someone else find their balance!</p>
    <div class="spacer"></div>
    <button class="opt tile" data-a="share" style="max-width:220px;margin:0 auto;background:none;color:var(--cream)">
      <span class="em" style="font-size:90px">🍻</span><span style="font-size:24px">Cheers!</span>
    </button>
    <div class="spacer"></div>
    <p class="fine">Thanks for your support 🙏</p>
    <button class="cta" data-a="next">Next</button>
  </section>`,

  home: () => {
    const p = state.profile!
    const now = new Date()
    const t = tabFor(state, weekStart(now))
    const d = drinkById(p.drink)
    const toNext = Math.ceil(costOf(p) * (1 - t.progress))
    const n = streak(state, now)
    const weekStartD = weekStart(now)
    const items = [
      ...state.workouts.filter((w) => new Date(w.at) >= weekStartD).map((w) => ({ kind: 'w' as const, at: w.at, w })),
      ...state.drinks.filter((x) => new Date(x.at) >= weekStartD).map((x) => ({ kind: 'd' as const, at: x.at, x })),
    ].sort((a, b) => b.at.localeCompare(a.at))
    const past = Array.from({ length: 6 }, (_, i) => addDays(weekStartD, -7 * (6 - i)))
      .filter((w) => w.getTime() >= addDays(weekStart(new Date(state.onboardedAt!)), -7).getTime())
      .map((w) => ({ w, t: tabFor(state, w) }))
    const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
    return `<section class="screen">
      ${header()}

      <div class="card" style="text-align:center">
        <h2>Your Tab · This Week</h2>
        <p class="tab-num ${t.balance < 0 ? 'neg' : t.balance > 0 ? 'pos' : ''}">${t.balance > 0 ? '+' : ''}${t.balance}</p>
        <p style="margin:0 0 10px;font-weight:600">${balanceLabel(t.balance)}</p>
        ${n > 0 ? `<span class="pill">🔥 ${n} week streak</span>` : `<span class="pill" style="background:var(--cream)">🔥 Stay in balance to start a streak</span>`}
        <div class="duo" style="margin-top:20px;gap:48px">
          <div><div class="em">🔥</div><span>Earned</span><b>${t.earned}</b></div>
          <div><div class="em">😋</div><span>Enjoyed</span><b>${t.enjoyed}</b></div>
          <div><div class="em">⚡</div><span>Calories</span><b>${fmt(t.kcal)}</b></div>
        </div>
        <div class="next" style="text-align:left">
          <span class="bottle lg">${bottleSVG(t.progress)}</span>
          <div><b style="font-size:19px">${fmt(toNext)} calories</b><br><span class="muted" style="color:var(--cream-dim)">to your next ${esc(d.name.toLowerCase())} (${p.ratio}x burn level)</span></div>
        </div>
      </div>

      <div class="actions">
        <button class="cta" data-a="log-workout">🏃 Log a workout</button>
        <button class="cta alt" data-a="log-drink">${d.emoji} I enjoyed one</button>
      </div>

      <div class="card">
        <h2>This week</h2>
        <p class="muted">Calories adding up · 🍺 lines are drinks earned</p>
        ${weekProgressChart(state, now)}
        ${items.length ? `<ul class="list">${items.map((it) => it.kind === 'w'
          ? `<li><span class="em">${activityById(it.w.activity).emoji}</span><span class="what">${esc(activityById(it.w.activity).name)} · ${fmt(it.w.kcal)} cal<small>${day(it.w.at)}${it.w.minutes ? ` · ${it.w.minutes} min` : ''}</small></span><button class="x" data-a="del-w" data-v="${it.w.id}" aria-label="Delete workout">✕</button></li>`
          : `<li><span class="em">${drinkById(it.x.drink).emoji}</span><span class="what">${it.x.count} × ${esc(drinkById(it.x.drink).name)}<small>${day(it.x.at)}</small></span><button class="x" data-a="del-d" data-v="${it.x.id}" aria-label="Delete drink">✕</button></li>`).join('')}</ul>`
          : `<p class="muted" style="margin-top:10px">Nothing logged yet this week. Log a workout to get the line climbing.</p>`}
      </div>

      ${past.length ? `<div class="card"><h2>Past weeks</h2><p class="muted">Drinks earned each week</p>
        ${pastWeeksChart(state, now)}
        <p class="lbl" style="margin-top:14px">Balance · earned minus enjoyed</p>
        <div class="weeks">${past.map(({ w, t: pt }) => `<div><b class="${pt.balance < 0 ? 'bad' : 'good'}">${pt.balance > 0 ? '+' : ''}${pt.balance}</b>${w.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</div>`).join('')}</div></div>` : ''}

      <p class="disclaimer">Made by <a href="https://bsky.app/profile/${esc(HOST_HANDLE)}" target="_blank" rel="noopener">@${esc(HOST_HANDLE)}</a>. Calorie numbers are estimates. Grit to Growler is for adults of legal drinking age and isn't medical advice. Please drink responsibly and never drink and drive.</p>
    </section>`
  },
}

// ---------------------------------------------------------------- sheets (home)

let sheet: null | 'workout' | 'settings' = null
const wf = { activity: 'run', minutes: '', kcal: '', intensity: 'moderate' as Intensity, when: '' }

function todayISO() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function sheetHTML(): string {
  if (sheet === 'workout') {
    const est = wf.minutes ? estimateKcal(wf.activity, Number(wf.minutes) || 0, wf.intensity) : 0
    return `<div class="sheet-wrap" data-a="close-sheet"><div class="sheet" role="dialog" aria-modal="true" aria-label="Log a workout">
      <h2>Log a workout <button class="icon-btn" data-a="close-sheet" aria-label="Close">✕</button></h2>
      <div class="chips">${ACTIVITIES.map((a) => `<button class="chip${wf.activity === a.id ? ' on' : ''}" data-a="wf-act" data-v="${a.id}">${a.emoji} ${esc(a.name)}</button>`).join('')}</div>
      <p class="lbl">Effort</p>
      <div class="seg">${(['easy', 'moderate', 'hard'] as Intensity[]).map((i) => `<button class="${wf.intensity === i ? 'on' : ''}" data-a="wf-int" data-v="${i}">${i[0].toUpperCase() + i.slice(1)}</button>`).join('')}</div>
      <div class="row">
        <div class="field"><label for="wf-min">Minutes</label><input class="input" id="wf-min" inputmode="numeric" pattern="[0-9]*" data-wf="minutes" value="${esc(wf.minutes)}" placeholder="30"></div>
        <div class="field"><label for="wf-kcal">Calories</label><input class="input" id="wf-kcal" inputmode="numeric" pattern="[0-9]*" data-wf="kcal" value="${esc(wf.kcal)}" placeholder="${est || 'from watch'}"></div>
      </div>
      <div class="field"><label for="wf-when">Date</label><input class="input" type="date" id="wf-when" data-wf="when" value="${esc(wf.when || todayISO())}" max="${todayISO()}"></div>
      <p class="fine" id="wf-note">${wf.kcal ? 'Using your calories.' : est ? `About ${fmt(est)} calories (estimate). Have a number from your watch? Enter it above.` : 'Enter minutes, or calories from your watch.'}</p>
      <button class="cta" data-a="wf-save">Add workout</button>
    </div></div>`
  }
  if (sheet === 'settings') {
    const p = state.profile!
    return `<div class="sheet-wrap" data-a="close-sheet"><div class="sheet" role="dialog" aria-modal="true" aria-label="Settings">
      <h2>Settings <button class="icon-btn" data-a="close-sheet" aria-label="Close">✕</button></h2>
      <p class="lbl">Burn level · burn ${fmt(Math.round(costOf(p)))} calories per ${esc(drinkById(p.drink).name.toLowerCase())}</p>
      <div class="counter" style="margin:4px 0 18px">
        <button data-a="ratio-" aria-label="Lower burn level">–</button>
        <p class="ratio" style="font-size:64px">${p.ratio}x</p>
        <button data-a="ratio+" aria-label="Raise burn level">+</button>
      </div>
      ${be ? `<div class="field"><label for="nick">Leaderboard name</label>
        <input class="input" id="nick" maxlength="20" value="${esc(nicknameInfo().nickname)}" placeholder="${esc(nicknameInfo().suggested)}" /></div>
      <p class="fine" style="text-align:left;margin-top:-6px">Leave blank to show “${esc(nicknameInfo().suggested)}”. Or pick a nickname.</p>
      <button class="cta alt" data-a="save-nick" style="margin:0 0 22px;background:var(--cream);box-shadow:0 6px 0 #c9b89d">Save name</button>` : ''}
      <p class="lbl">Your drink</p>
      <div class="opts" style="margin:8px 0 22px">${DRINKS.map((d) =>
        opt({ id: d.id, emoji: d.emoji, label: d.name, detail: `about ${d.kcal} cal` }, p.drink === d.id, 'set-drink')).join('')}</div>
      <button class="cta alt" data-a="export" style="background:var(--cream);box-shadow:0 6px 0 #c9b89d">Download my data</button>
      <button class="ghost" data-a="redo">Redo sign-up questions</button>
      <button class="ghost" data-a="signout">Sign out${be ? ` (@${esc(be.handle)})` : ''}</button>
      <button class="ghost danger" data-a="wipe">Delete all my data</button>
      <p class="disclaimer">Your drinks, burn level and answers are stored only in this browser. Weekly calories, workouts and streak are shared with your teams through your Bluesky account.</p>
    </div></div>`
  }
  return ''
}

function toast(msg: string, undo?: () => void) {
  document.querySelector('.toast')?.remove()
  const t = document.createElement('div')
  t.className = 'toast'
  t.setAttribute('role', 'status')
  t.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button>Undo</button>' : ''}`
  if (undo) t.querySelector('button')!.onclick = () => { undo(); t.remove() }
  document.body.appendChild(t)
  window.setTimeout(() => t.remove(), 4000)
}

// ---------------------------------------------------------------- render + events

let openSheet: null | 'workout' | 'settings' = null
function render() {
  const scroll = app.querySelector('.sheet')?.scrollTop ?? 0
  app.innerHTML = (SCREENS[screen] ?? SCREENS.welcome)() + (screen === 'home' || screen === 'board' ? sheetHTML() : '')
  const el = app.querySelector<HTMLElement>('.sheet')
  if (el && sheet === openSheet) el.scrollTop = scroll
  else el?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true })
  openSheet = sheet
  if (screen === 'board') mountBoard()
  if (screen === 'home' && !sheet) maybeAcceptInvite()
  if (screen === 'signin') bindSignin()
}

function commit() { save(state); render(); syncWeeks() }

function bindSignin() {
  const form = app.querySelector<HTMLFormElement>('form.signin')!
  const input = form.querySelector<HTMLInputElement>('input[name=handle]')!
  attachHandleTypeahead(input)
  pendingInviteTeam().then((t) => {
    const el = app.querySelector<HTMLElement>('.invite-banner')
    if (t && el) { el.innerHTML = `<b>${esc(t.emoji)} You're invited to join ${esc(t.name)}!</b> Sign in and we'll add you.`; el.hidden = false }
  }).catch(() => {})
  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    const handle = input.value.trim().replace(/^@/, '')
    if (!handle) { signinError = 'Type your Bluesky handle, like name.bsky.social.'; return render() }
    const btn = form.querySelector<HTMLButtonElement>('button[type=submit]')!
    btn.disabled = true
    btn.textContent = 'Opening Bluesky…'
    try {
      await signIn(handle) // leaves the page
    } catch (err) {
      console.error(err)
      signinError = `Couldn't find “${handle}”. Check the spelling. It usually looks like name.bsky.social.`
      render()
    }
  })
}

app.addEventListener('click', async (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-a]')
  if (!el) return
  const a = el.dataset.a!
  const v = el.dataset.v ?? ''
  if (a === 'close-sheet' && el.classList.contains('sheet-wrap') && e.target !== el) return

  if (a.startsWith('pick:')) {
    ;(draft as any)[a.slice(5)] = v
    render()
    later(nextStep, 220)
    return
  }
  if (a.startsWith('toggle:')) {
    const list = (draft as any)[a.slice(7)] as string[]
    const i = list.indexOf(v)
    i >= 0 ? list.splice(i, 1) : list.push(v)
    return render()
  }

  switch (a) {
    case 'start': return go(be ? 'goals' : 'signin')
    case 'to-welcome': signinError = ''; return go('welcome')
    case 'chart-pt': {
      const out = el.closest('figure')?.querySelector('.chart-readout')
      if (out) out.textContent = el.dataset.tip ?? ''
      el.closest('svg')?.querySelectorAll('.ch-hit.on').forEach((h) => h.classList.remove('on'))
      el.classList.add('on')
      return
    }
    case 'tab-home': return go('home')
    case 'tab-board': return go('board')
    case 'admin': return openAdmin()
    case 'signout':
      if (session) await signOut(session)
      localStorage.removeItem('g2g-demo-profile')
      location.href = location.pathname
      return
    case 'next': return nextStep()
    case 'back': return prevStep()
    case 'skip-lw': draft.lastWeek = {}; return nextStep()
    case 'enjoy+': case 'sip': draft.enjoyed = Math.min(99, draft.enjoyed + 1); return render()
    case 'enjoy-': draft.enjoyed = Math.max(0, draft.enjoyed - 1); return render()
    case 'share': {
      const data = { title: 'Grit to Growler', text: 'Sweat first, sip later. I\'m earning my drinks with Grit to Growler 🍻', url: location.href.split('?')[0] }
      try {
        if (navigator.share) await navigator.share(data)
        else { await navigator.clipboard.writeText(`${data.text} ${data.url}`); toast('Link copied. Share it with a friend!') }
      } catch { /* share cancelled */ }
      return
    }

    // home
    case 'settings': sheet = 'settings'; return render()
    case 'log-workout':
      Object.assign(wf, { activity: state.profile!.activities[0] ?? 'run', minutes: '', kcal: '', intensity: 'moderate', when: '' })
      sheet = 'workout'
      return render()
    case 'close-sheet': sheet = null; return render()
    case 'wf-act': wf.activity = v; return render()
    case 'wf-int': wf.intensity = v as Intensity; return render()
    case 'wf-save': {
      const minutes = Number(wf.minutes) || 0
      const kcal = Number(wf.kcal) || (minutes ? estimateKcal(wf.activity, minutes, wf.intensity) : 0)
      if (kcal <= 0) return toast('Add minutes or calories first')
      const [y, m, d] = (wf.when || todayISO()).split('-').map(Number)
      const at = new Date(y, m - 1, d, new Date().getHours(), new Date().getMinutes())
      const w: Workout = { id: uid(), at: at.toISOString(), activity: wf.activity, minutes, kcal }
      state.workouts.push(w)
      sheet = null
      commit()
      return toast(`+${fmt(kcal)} calories earned 🔥`, () => { state.workouts = state.workouts.filter((x) => x.id !== w.id); commit() })
    }
    case 'log-drink': {
      const p = state.profile!
      const x: DrinkLog = { id: uid(), at: new Date().toISOString(), drink: p.drink, count: 1 }
      state.drinks.push(x)
      commit()
      return toast(`Cheers! 1 ${drinkById(p.drink).name.toLowerCase()} on the tab`, () => { state.drinks = state.drinks.filter((d) => d.id !== x.id); commit() })
    }
    case 'del-w': state.workouts = state.workouts.filter((w) => w.id !== v); return commit()
    case 'del-d': state.drinks = state.drinks.filter((d) => d.id !== v); return commit()
    case 'ratio-': state.profile!.ratio = Math.max(1, state.profile!.ratio - 0.5); return commit()
    case 'ratio+': state.profile!.ratio = Math.min(5, state.profile!.ratio + 0.5); return commit()
    case 'save-nick': {
      const v = (document.getElementById('nick') as HTMLInputElement | null)?.value ?? ''
      try {
        await saveNickname(v)
        toast(v.trim() ? `You'll show as “${v.trim().slice(0, 20)}” ✅` : `You'll show as “${nicknameInfo().suggested}” ✅`)
        return render()
      } catch {
        return toast('Couldn’t save your name. Try again.')
      }
    }
    case 'set-drink': state.profile!.drink = v; return commit()
    case 'export': {
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' })
      const link = document.createElement('a')
      link.href = URL.createObjectURL(blob)
      link.download = 'grit-to-growler-data.json'
      link.click()
      URL.revokeObjectURL(link.href)
      return
    }
    case 'redo': {
      const p = state.profile!
      // Logged workouts and drinks are kept; anything entered for "last week" is added on top.
      draft = { ...newDraft(), ...p, goals: [...p.goals], activities: [...p.activities] }
      redoing = true
      sheet = null
      return go('goals')
    }
    case 'wipe':
      if (!confirm('Delete all your Grit to Growler data from this device and your shared records (profile, weekly totals, teams you created) from your Bluesky account? This can\'t be undone.')) return
      try {
        await be?.deleteAll()
      } catch (err) {
        console.error(err)
        return toast('Couldn’t reach Bluesky to delete your shared records. Nothing was deleted. Try again.')
      }
      try { localStorage.removeItem(`g2g:synced:${be?.did}`) } catch { /* ignore */ }
      wipe()
      state = emptyState()
      draft = newDraft()
      sheet = null
      return go('welcome')
  }
})

app.addEventListener('input', (e) => {
  const el = e.target as HTMLInputElement
  if (el.dataset.lw) {
    const id = el.dataset.lw
    draft.lastWeek[id] = { ...(draft.lastWeek[id] ?? { minutes: '', kcal: '' }), [el.dataset.k!]: el.value.replace(/\D/g, '').slice(0, 5) }
    if (el.dataset.k === 'minutes') {
      const k = document.getElementById(`k-${id}`) as HTMLInputElement | null
      if (k) k.placeholder = el.value ? String(estimateKcal(id, Number(el.value) || 0, 'moderate')) : '—'
    }
  }
  if (el.dataset.wf) {
    const k = el.dataset.wf as 'minutes' | 'kcal' | 'when'
    wf[k] = k === 'when' ? el.value : el.value.replace(/\D/g, '').slice(0, 5)
    const est = wf.minutes ? estimateKcal(wf.activity, Number(wf.minutes) || 0, wf.intensity) : 0
    const kc = document.getElementById('wf-kcal') as HTMLInputElement | null
    if (kc) kc.placeholder = est ? String(est) : 'from watch'
    const note = document.getElementById('wf-note')
    if (note) note.textContent = wf.kcal ? 'Using your calories.' : est ? `About ${fmt(est)} calories (estimate). Have a number from your watch? Enter it above.` : 'Enter minutes, or calories from your watch.'
  }
})

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && sheet) { sheet = null; render() }
})

// ---------------------------------------------------------------- start-up

async function boot() {
  render()
  captureInvite()
  const params = new URLSearchParams(location.search)
  try {
    if (isDemo) {
      be = demoBackend(params.has('admin'))
    } else {
      session = await initSession()
      if (location.hash.includes('code=') || location.hash.includes('error=') || params.has('code') || params.has('iss'))
        history.replaceState(null, '', location.pathname)
      if (session) {
        const prof = await session.agent.getProfile({ actor: session.did }).then((r) => r.data).catch(() => null)
        be = realBackend(session.agent, session.did, prof?.handle ?? '', prof?.displayName?.trim() || prof?.handle?.split('.')[0] || '')
      }
    }
  } catch (e) {
    console.error(e)
    signinError = 'Sign-in didn’t finish. Please try again.'
    return go('signin')
  }
  if (!be) return go('welcome')

  setUser(be.did)
  state = load()
  const roster = await Promise.race([be.loadRoster(), new Promise<ReturnType<typeof emptyRoster>>((r) => setTimeout(() => r(emptyRoster()), 4000))])
  let pub = await be.getProfile().catch(() => null)
  if (!pub) {
    pub = { name: be.displayName || be.handle.split('.')[0], createdAt: new Date().toISOString() }
    await be.saveProfile(pub).catch((e) => console.error('Profile save failed', e))
  }
  initSocial({
    be, isDemo, roster, pub,
    getState: () => state,
    toast: (m) => toast(m),
    rerender: () => render(),
  })
  if (state.profile) syncWeeks()
  closeSheet()
  go(state.profile ? 'home' : 'welcome')
}

boot()
