// Everything Grit to Growler knows lives in this browser (localStorage). Nothing is sent anywhere.

export type Drink = { id: string; emoji: string; name: string; plural: string; kcal: number }

/** Calories are typical servings; change them here. The first four are offered during sign-up. */
export const DRINKS: Drink[] = [
  { id: 'beer', emoji: '🍺', name: 'Beer', plural: 'House Beers', kcal: 150 },
  { id: 'wine', emoji: '🍷', name: 'Wine', plural: 'Glasses of Wine', kcal: 125 },
  { id: 'margarita', emoji: '🍹', name: 'Margarita', plural: 'Margaritas', kcal: 250 },
  { id: 'whiskey', emoji: '🥃', name: 'Whiskey', plural: 'Whiskeys', kcal: 105 },
  { id: 'ipa', emoji: '🍺', name: 'IPA', plural: 'IPAs', kcal: 200 },
  { id: 'light', emoji: '🍺', name: 'Light Beer', plural: 'Light Beers', kcal: 100 },
  { id: 'stout', emoji: '🍺', name: 'Stout', plural: 'Stouts', kcal: 210 },
  { id: 'cider', emoji: '🍏', name: 'Hard Cider', plural: 'Hard Ciders', kcal: 165 },
  { id: 'seltzer', emoji: '🫧', name: 'Hard Seltzer', plural: 'Hard Seltzers', kcal: 100 },
  { id: 'bubbly', emoji: '🥂', name: 'Bubbly', plural: 'Glasses of Bubbly', kcal: 90 },
  { id: 'cocktail', emoji: '🍸', name: 'Cocktail', plural: 'Cocktails', kcal: 200 },
  { id: 'growler', emoji: '🫙', name: 'Growler share', plural: 'Growler Pours', kcal: 180 },
]

export type Activity = { id: string; emoji: string; name: string; kcalPerMin: number }

/** Rough calories per minute at a moderate effort. Used only when someone doesn't enter calories from their watch. */
export const ACTIVITIES: Activity[] = [
  { id: 'walk', emoji: '🚶', name: 'Go on walks', kcalPerMin: 4.5 },
  { id: 'run', emoji: '🏃', name: 'Running', kcalPerMin: 11 },
  { id: 'cycle', emoji: '🚴', name: 'Cycling', kcalPerMin: 8 },
  { id: 'yoga', emoji: '🧘', name: 'Yoga', kcalPerMin: 3.5 },
  { id: 'strength', emoji: '🏋️', name: 'Strength training', kcalPerMin: 6 },
  { id: 'sports', emoji: '🎾', name: 'Sports', kcalPerMin: 8 },
  { id: 'other', emoji: '💪', name: 'Something else', kcalPerMin: 6 },
]

export const INTENSITY = { easy: 0.75, moderate: 1, hard: 1.3 } as const
export type Intensity = keyof typeof INTENSITY

export const GOALS = [
  { id: 'earn', emoji: '🔥', label: 'I want to earn my drinks' },
  { id: 'smarter', emoji: '🍺', label: 'I want to drink smarter' },
  { id: 'balance', emoji: '☯️', label: 'I want better balance' },
  { id: 'track', emoji: '📊', label: 'I want to track what I drink' },
  { id: 'target', emoji: '🎯', label: 'I want a goal to work toward' },
]

export const LEVELS = [
  { id: 'light', emoji: '😐', label: 'Light', detail: 'Occasional workouts or long walks', base: 1 },
  { id: 'moderate', emoji: '😄', label: 'Moderate', detail: 'Workout 2–3x / week', base: 1.5 },
  { id: 'active', emoji: '😅', label: 'Active', detail: 'Workout 4–5x / week', base: 2 },
  { id: 'very', emoji: '🥵', label: 'Very active', detail: 'Athlete, constantly working out', base: 2.5 },
]

export const SEXES = [
  { id: 'male', emoji: '♂️', label: 'Male' },
  { id: 'female', emoji: '♀️', label: 'Female' },
  { id: 'other', emoji: '⚧️', label: 'Prefer not to say' },
]

export const AGES = ['21–34', '35–44', '45–55', '56–64', '65+']

export const WEEKLY_DRINKS = [
  { id: '0', emoji: '😇', label: 'None right now' },
  { id: '1-4', emoji: '😇', label: '1–4' },
  { id: '5-9', emoji: '🙂', label: '5–9' },
  { id: '10-14', emoji: '😬', label: '10–14' },
  { id: '15+', emoji: '😵', label: '15 or more' },
]

export const INTENTIONS = [
  { id: 'cut', emoji: '💪', label: 'Cutting back', bump: 1 },
  { id: 'steady', emoji: '⚖️', label: 'Keeping it steady', bump: 0.5 },
  { id: 'track', emoji: '👀', label: 'Just keeping track', bump: 0 },
]

export type Workout = { id: string; at: string; activity: string; minutes: number; kcal: number }
export type DrinkLog = { id: string; at: string; drink: string; count: number }

export type Profile = {
  goals: string[]
  drink: string
  level: string
  activities: string[]
  sex: string
  age: string
  weekly: string
  intention: string
  ratio: number
}

export type State = {
  version: 1
  profile: Profile | null
  workouts: Workout[]
  drinks: DrinkLog[]
  onboardedAt: string | null
}

// One saved copy per signed-in Bluesky account, so people sharing a browser don't mix data.
let KEY = 'grit-to-growler:v1'
export function setUser(did: string) {
  KEY = `grit-to-growler:v1:${did}`
}

export function emptyState(): State {
  return { version: 1, profile: null, workouts: [], drinks: [], onboardedAt: null }
}

export function load(): State {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const s = JSON.parse(raw) as State
      if (s && s.version === 1) return s
    }
  } catch {
    /* private mode or corrupt data: start fresh */
  }
  return emptyState()
}

export function save(s: State) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s))
  } catch {
    /* storage unavailable: the app still works for this visit */
  }
}

export function wipe() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    /* ignore */
  }
}

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36)

export const drinkById = (id: string) => DRINKS.find((d) => d.id === id) ?? DRINKS[0]
export const activityById = (id: string) => ACTIVITIES.find((a) => a.id === id) ?? ACTIVITIES[ACTIVITIES.length - 1]

/** Burn level: how many calories you burn for each calorie you drink. Active + cutting back = 3x. */
export function recommendRatio(level: string, intention: string): number {
  const base = LEVELS.find((l) => l.id === level)?.base ?? 1.5
  const bump = INTENTIONS.find((i) => i.id === intention)?.bump ?? 0
  return Math.max(1, Math.round((base + bump) * 2) / 2)
}

export function estimateKcal(activity: string, minutes: number, intensity: Intensity): number {
  return Math.round(activityById(activity).kcalPerMin * minutes * INTENSITY[intensity])
}

/** Calories that must be burned to earn one of this drink. */
export const costOf = (p: Profile) => drinkById(p.drink).kcal * p.ratio

// ---- Weeks run Monday to Sunday, in local time ----

export function weekStart(d: Date): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  const dow = (x.getDay() + 6) % 7 // Monday = 0
  x.setDate(x.getDate() - dow)
  return x
}

export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)

const inWeek = (iso: string, start: Date) => {
  const t = new Date(iso).getTime()
  return t >= start.getTime() && t < addDays(start, 7).getTime()
}

export type Tab = {
  start: Date
  kcal: number
  earned: number // whole drinks earned
  progress: number // 0..1 toward the next drink
  enjoyed: number
  balance: number // earned - enjoyed
}

export function tabFor(s: State, start: Date): Tab {
  const p = s.profile!
  const kcal = s.workouts.filter((w) => inWeek(w.at, start)).reduce((a, w) => a + w.kcal, 0)
  const cost = costOf(p)
  const earned = Math.floor(kcal / cost)
  const progress = (kcal % cost) / cost
  const enjoyed = s.drinks.filter((d) => inWeek(d.at, start)).reduce((a, d) => a + d.count, 0)
  return { start, kcal, earned, progress, enjoyed, balance: earned - enjoyed }
}

/**
 * Week streak: consecutive weeks, counting back from last week, where you earned at least what you enjoyed.
 * The current week adds to the streak once it's in balance; it never breaks it while still in progress.
 * Weeks before you joined don't count, except the "last week" you logged during sign-up.
 */
export function streak(s: State, now = new Date()): number {
  if (!s.profile || !s.onboardedAt) return 0
  const first = addDays(weekStart(new Date(s.onboardedAt)), -7)
  let n = 0
  let w = addDays(weekStart(now), -7)
  while (w.getTime() >= first.getTime()) {
    const t = tabFor(s, w)
    if (t.balance < 0) break
    n++
    w = addDays(w, -7)
  }
  const cur = tabFor(s, weekStart(now))
  if (cur.balance >= 0 && (cur.kcal > 0 || cur.enjoyed > 0)) n++
  return n
}

export function balanceLabel(balance: number): string {
  if (balance === 0) return 'Perfect balance'
  if (balance > 0) return balance === 1 ? '1 drink in the bank' : `${balance} drinks in the bank`
  return balance === -1 ? '1 drink over your tab' : `${-balance} drinks over your tab`
}

/** YYYY-MM-DD for a local date. */
export const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/**
 * The weekly totals that are shared with teammates: calories, workouts, minutes and streak.
 * Drinks are used to work out the streak but are never included.
 */
export function weekStats(s: State, now = new Date()) {
  if (!s.profile || !s.onboardedAt) return []
  const out: { weekStart: string; kcal: number; workouts: number; minutes: number; earned: number; streak: number }[] = []
  const first = addDays(weekStart(new Date(s.onboardedAt)), -7)
  for (let w = first; w.getTime() <= weekStart(now).getTime(); w = addDays(w, 7)) {
    const ws = s.workouts.filter((x) => inWeek(x.at, w))
    const endOfWeek = addDays(w, 6)
    out.push({
      weekStart: dayKey(w),
      kcal: ws.reduce((a, x) => a + x.kcal, 0),
      earned: tabFor(s, w).earned, // drinks earned by working out (not drinks had)
      workouts: ws.length,
      minutes: ws.reduce((a, x) => a + (x.minutes || 0), 0),
      streak: streak(s, endOfWeek.getTime() > now.getTime() ? now : endOfWeek),
    })
  }
  return out
}
