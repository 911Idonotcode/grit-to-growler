import type { Agent } from '@atproto/api'
import { ADMIN_HANDLES, COLLECTION_PROFILE, COLLECTION_ROSTER, COLLECTION_TEAM, COLLECTION_WEEK } from './config'

/**
 * Everything that is shared with other people lives here.
 *
 * What's shared (public records in each person's own Bluesky account):
 *   profile  – display name, teams, whether to appear on boards
 *   week     – one per week: calories burned, workouts, minutes, streak
 *   team     – name + emoji, in the creator's account
 *   roster   – the organizer's team adds/removes
 * What's NOT shared: drinks had, burn level, sign-up answers. Those stay on the device.
 */

export interface PubProfile {
  name: string
  /** Optional short name for leaderboards (e.g. "Dre"). Otherwise first name + last initial. */
  nickname?: string
  teams?: string[]
  /** Teams the person chose to leave (overrides an organizer add). */
  leftTeams?: string[]
  /** Listed on team leaderboards (default: yes). */
  showOnBoard?: boolean
  createdAt: string
}

export interface WeekStat {
  /** Monday of the week, YYYY-MM-DD. Also the record key. */
  weekStart: string
  kcal: number
  workouts: number
  minutes: number
  /** Drinks earned by working out that week, at the person's own burn level. Not drinks had. */
  earned?: number
  /** Week streak as of this week. */
  streak: number
  updatedAt: string
}

export interface Team {
  name: string
  emoji: string
  createdAt: string
}

export interface RosterEntry { team: string; did: string }
export interface Roster { add: RosterEntry[]; remove: RosterEntry[]; updatedAt: string }
export const emptyRoster = (): Roster => ({ add: [], remove: [], updatedAt: '' })

export interface Member {
  did: string
  handle: string
  name: string
  nickname?: string
  avatar?: string
  teams: string[]
  weeks: WeekStat[]
  hidden: boolean
  isYou: boolean
}

// ── roster logic (same as the advent calendar) ──

const same = (a: RosterEntry, b: RosterEntry) => a.team === b.team && a.did === b.did

/** The teams someone is really on, once the organizer's roster is applied. */
export function effectiveTeams(did: string, profile: Pick<PubProfile, 'teams' | 'leftTeams'> | null, roster: Roster): string[] {
  const added = roster.add.filter((e) => e.did === did).map((e) => e.team)
  const removed = new Set(roster.remove.filter((e) => e.did === did).map((e) => e.team))
  const left = new Set(profile?.leftTeams ?? [])
  return [...new Set([...(profile?.teams ?? []), ...added])].filter((t) => !removed.has(t) && !left.has(t))
}

export const isRemoved = (roster: Roster, did: string, team: string) => roster.remove.some((e) => same(e, { did, team }))

export function rosterSet(roster: Roster, did: string, team: string, member: boolean): Roster {
  const e = { did, team }
  return {
    add: [...roster.add.filter((x) => !same(x, e)), ...(member ? [e] : [])],
    remove: [...roster.remove.filter((x) => !same(x, e)), ...(member ? [] : [e])],
    updatedAt: new Date().toISOString(),
  }
}

// ── invite codes: "<did>~<rkey>" ⇄ at://<did>/<team collection>/<rkey> ──

export const teamCode = (uri: string) => {
  const [, , did, , rkey] = uri.split('/')
  return `${did}~${rkey}`
}
export const teamUri = (code: string) => {
  const i = code.indexOf('~')
  if (i < 0) return null
  const did = code.slice(0, i)
  const rkey = code.slice(i + 1)
  if (!/^did:[a-z]+:[A-Za-z0-9._:%-]+$/.test(did) || !/^[A-Za-z0-9._:~-]{1,512}$/.test(rkey)) return null
  return `at://${did}/${COLLECTION_TEAM}/${rkey}`
}

// ── leaderboard names ──

/** "Andres Castañeda" → "Andres C."; one word stays as is. Emoji and extra spaces are dropped. */
export function shortName(full: string): string {
  const words = full.replace(/[^\p{L}\p{M}\p{N}'’.\- ]/gu, ' ').split(/\s+/).filter(Boolean)
  if (!words.length) return 'Member'
  const first = words[0].slice(0, 16)
  return words.length === 1 ? first : `${first} ${words[words.length - 1][0].toUpperCase()}.`
}

/** What leaderboards show: the nickname if set, otherwise first name + last initial. */
export const boardName = (m: { name: string; nickname?: string }) => (m.nickname?.trim() || shortName(m.name)).slice(0, 20)

// ── leaderboard math ──

export function memberStats(m: Member, thisWeek: string, lastWeek: string) {
  const wk = m.weeks.find((w) => w.weekStart === thisWeek)
  const latest = [...m.weeks].sort((a, b) => b.weekStart.localeCompare(a.weekStart))[0]
  // A streak only counts if it was recorded this week or last week.
  const streak = latest && latest.weekStart >= lastWeek ? latest.streak : 0
  return {
    weekKcal: wk?.kcal ?? 0,
    weekWorkouts: wk?.workouts ?? 0,
    weekEarned: wk?.earned ?? 0,
    totalEarned: m.weeks.reduce((a, w) => a + (w.earned ?? 0), 0),
    totalKcal: m.weeks.reduce((a, w) => a + w.kcal, 0),
    totalWorkouts: m.weeks.reduce((a, w) => a + w.workouts, 0),
    streak,
  }
}

// ── backend ──

export interface Backend {
  did: string
  handle: string
  displayName: string
  getProfile(): Promise<PubProfile | null>
  saveProfile(p: PubProfile): Promise<void>
  saveWeeks(weeks: WeekStat[]): Promise<void>
  createTeam(team: Team): Promise<string>
  loadTeam(uri: string): Promise<Team | null>
  /** Everyone sharing a team with `teams` (not hidden), excluding you. */
  loadTeammates(teams: string[], roster: Roster): Promise<Member[]>
  /** Admin: everyone with a profile, excluding you. */
  loadEveryone(roster: Roster): Promise<Member[]>
  loadRoster(): Promise<Roster>
  saveRoster(r: Roster): Promise<void>
  deleteAll(): Promise<void>
  signOut(): Promise<void>
}

export const isAdminHandle = (handle: string) => ADMIN_HANDLES.map((h) => h.toLowerCase()).includes(handle.toLowerCase())
export const isOrganizerHandle = (handle: string) => handle.toLowerCase() === ADMIN_HANDLES[0].toLowerCase()

const RELAY = 'https://relay1.us-east.bsky.network'
const APPVIEW = 'https://public.api.bsky.app'
const PLC = 'https://plc.directory'
const MAX_MEMBERS = 500

async function getJson(url: string) {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`${r.status} ${url}`)
  return r.json()
}

const pdsCache = new Map<string, Promise<string>>()
function pdsOf(did: string): Promise<string> {
  if (!pdsCache.has(did)) {
    pdsCache.set(did, (async () => {
      const doc = did.startsWith('did:web:') ? await getJson(`https://${did.slice(8)}/.well-known/did.json`) : await getJson(`${PLC}/${did}`)
      const svc = (doc.service ?? []).find((s: { id: string }) => s.id.endsWith('#atproto_pds'))
      if (!svc) throw new Error(`no PDS for ${did}`)
      return svc.serviceEndpoint as string
    })())
  }
  return pdsCache.get(did)!
}

async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = []
  let i = 0
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++
      out[idx] = await fn(items[idx])
    }
  }))
  return out
}

/** All accounts with a Grit to Growler profile, from the relay's public collection index. */
async function memberDids(): Promise<string[]> {
  const dids: string[] = []
  let cursor = ''
  do {
    const q = new URLSearchParams({ collection: COLLECTION_PROFILE, limit: '500' })
    if (cursor) q.set('cursor', cursor)
    const res = await getJson(`${RELAY}/xrpc/com.atproto.sync.listReposByCollection?${q}`)
    for (const r of res.repos ?? []) dids.push(r.did)
    cursor = res.cursor ?? ''
  } while (cursor && dids.length < MAX_MEMBERS)
  return dids
}

async function readMember(did: string, filter: Set<string> | 'all', roster: Roster) {
  const pds = await pdsOf(did)
  const xrpc = (m: string, q: Record<string, string>) => getJson(`${pds}/xrpc/${m}?${new URLSearchParams(q)}`)
  const prof = (await xrpc('com.atproto.repo.getRecord', { repo: did, collection: COLLECTION_PROFILE, rkey: 'self' })).value as PubProfile
  const teams = effectiveTeams(did, prof, roster)
  const shown = filter === 'all' ? teams : teams.filter((t) => filter.has(t))
  if (filter !== 'all' && (prof.showOnBoard === false || !shown.length)) return null // not a visible teammate: don't read further
  const weeks: WeekStat[] = []
  let cursor = ''
  do {
    const q: Record<string, string> = { repo: did, collection: COLLECTION_WEEK, limit: '100' }
    if (cursor) q.cursor = cursor
    const res = await xrpc('com.atproto.repo.listRecords', q)
    for (const r of res.records ?? []) {
      const v = r.value as WeekStat
      if (/^\d{4}-\d{2}-\d{2}$/.test(v.weekStart)) weeks.push({ ...v, kcal: Math.max(0, Number(v.kcal) || 0), workouts: Number(v.workouts) || 0, earned: Math.max(0, Number(v.earned) || 0), streak: Number(v.streak) || 0 })
    }
    cursor = res.cursor ?? ''
  } while (cursor)
  return { did, name: String(prof.name || '').slice(0, 40), nickname: String(prof.nickname || '').trim().slice(0, 20), teams: shown, weeks, hidden: prof.showOnBoard === false }
}

async function withBskyProfiles(list: Omit<Member, 'handle' | 'avatar' | 'isYou'>[]): Promise<Member[]> {
  const out = new Map<string, { handle: string; displayName?: string; avatar?: string }>()
  for (let i = 0; i < list.length; i += 25) {
    const q = new URLSearchParams()
    list.slice(i, i + 25).forEach((m) => q.append('actors', m.did))
    try {
      const res = await getJson(`${APPVIEW}/xrpc/app.bsky.actor.getProfiles?${q}`)
      for (const p of res.profiles ?? []) out.set(p.did, p)
    } catch {
      /* names still come from the profile record */
    }
  }
  return list.map((m) => {
    const p = out.get(m.did)
    return { ...m, handle: p?.handle ?? '', name: m.name || p?.displayName || p?.handle || 'Member', avatar: p?.avatar, isYou: false }
  })
}

export function realBackend(agent: Agent, did: string, handle: string, displayName: string): Backend {
  const repo = agent.com.atproto.repo
  const put = (collection: string, rkey: string, record: object) =>
    repo.putRecord({ repo: did, collection, rkey, record: { $type: collection, ...record }, validate: false })
  return {
    did, handle, displayName,
    async getProfile() {
      try {
        return (await repo.getRecord({ repo: did, collection: COLLECTION_PROFILE, rkey: 'self' })).data.value as unknown as PubProfile
      } catch {
        return null
      }
    },
    async saveProfile(p) { await put(COLLECTION_PROFILE, 'self', p) },
    async saveWeeks(weeks) {
      for (const w of weeks) await put(COLLECTION_WEEK, w.weekStart, w)
    },
    async createTeam(team) {
      const rkey = 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
      return (await put(COLLECTION_TEAM, rkey, team)).data.uri
    },
    async loadTeam(uri) {
      try {
        const [, , tdid, collection, rkey] = uri.split('/')
        const pds = await pdsOf(tdid)
        const v = (await getJson(`${pds}/xrpc/com.atproto.repo.getRecord?${new URLSearchParams({ repo: tdid, collection, rkey })}`)).value as Team
        return { name: String(v.name || 'Team').slice(0, 40), emoji: String(v.emoji || '🍺').slice(0, 8), createdAt: v.createdAt }
      } catch {
        return null
      }
    },
    async loadTeammates(teams, roster) {
      if (!teams.length) return []
      const want = new Set(teams)
      const dids = (await memberDids()).filter((d) => d !== did)
      const found = (await pool(dids, 6, (d) => readMember(d, want, roster).catch(() => null))).filter((m) => m !== null)
      return withBskyProfiles(found)
    },
    async loadEveryone(roster) {
      const dids = (await memberDids()).filter((d) => d !== did)
      const found = (await pool(dids, 6, (d) => readMember(d, 'all', roster).catch(() => null))).filter((m) => m !== null)
      return withBskyProfiles(found)
    },
    async loadRoster() {
      try {
        const org = (await getJson(`${APPVIEW}/xrpc/com.atproto.identity.resolveHandle?handle=${encodeURIComponent(ADMIN_HANDLES[0])}`)).did as string
        const pds = await pdsOf(org)
        const v = (await getJson(`${pds}/xrpc/com.atproto.repo.getRecord?${new URLSearchParams({ repo: org, collection: COLLECTION_ROSTER, rkey: 'self' })}`)).value as Roster
        return { add: v.add ?? [], remove: v.remove ?? [], updatedAt: v.updatedAt ?? '' }
      } catch {
        return emptyRoster()
      }
    },
    async saveRoster(r) { await put(COLLECTION_ROSTER, 'self', r) },
    async deleteAll() {
      for (const collection of [COLLECTION_WEEK, COLLECTION_PROFILE, COLLECTION_TEAM, COLLECTION_ROSTER]) {
        let cursor: string | undefined
        do {
          const res = await repo.listRecords({ repo: did, collection, limit: 100, cursor })
          const writes = res.data.records.map((r) => ({ $type: 'com.atproto.repo.applyWrites#delete' as const, collection, rkey: r.uri.split('/').pop()! }))
          if (writes.length) await repo.applyWrites({ repo: did, writes })
          cursor = res.data.cursor
        } while (cursor)
      }
    },
    async signOut() {
      /* replaced in main.ts with the OAuth session's sign-out */
    },
  }
}

// ── demo backend: ?demo (add &admin for the admin view). No network, nothing saved remotely. ──

export function demoBackend(admin: boolean): Backend {
  const did = 'did:plc:demo-you'
  const T1 = 'at://did:plc:demo-coach/io.github.911idonotcode.grittogrowler.team/tcrew'
  const T2 = 'at://did:plc:demo-sam/io.github.911idonotcode.grittogrowler.team/tlunch'
  const teams = new Map<string, Team>([
    [T1, { name: 'Trail Crew', emoji: '🥾', createdAt: '2026-11-01T00:00:00Z' }],
    [T2, { name: 'Lunch Lifters', emoji: '🏋️', createdAt: '2026-11-01T00:00:00Z' }],
  ])
  const monday = (back: number) => {
    const d = new Date()
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - 7 * back)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  }
  const people: [string, string, string, string[], number[], number][] = [
    ['did:plc:demo-coach', 'coachkim.bsky.social', 'Coach Kim', [T1], [2100, 1850, 2400], 3],
    ['did:plc:demo-sam', 'sam.bsky.social', 'Sam Rivera', [T1, T2], [1400, 1600, 900], 2],
    ['did:plc:demo-jo', 'jo.bsky.social', 'Jo Park', [T1], [600, 1200, 1100], 0],
    ['did:plc:demo-ali', 'ali.bsky.social', 'Ali Moreno', [T2], [1750, 1300, 1500], 1],
    ['did:plc:demo-dee', 'dee.bsky.social', 'Dee Okafor', [T2], [300, 950, 0], 0],
    ['did:plc:demo-max', 'max.bsky.social', 'Max Chen', [], [2600, 2200, 2500], 4],
  ]
  const others: Member[] = people.map(([pdid, handle, name, ts, kc, st]) => ({
    did: pdid, handle, name, teams: ts, hidden: false, isYou: false,
    weeks: kc.map((k, i) => ({ weekStart: monday(i), kcal: k, workouts: Math.round(k / 350), earned: Math.floor(k / 400), minutes: Math.round(k / 8), streak: Math.max(0, st - i), updatedAt: '' })),
  }))
  let profile: PubProfile | null = JSON.parse(localStorage.getItem('g2g-demo-profile') || 'null')
  let roster = emptyRoster()
  return {
    did,
    handle: admin ? ADMIN_HANDLES[0] : 'you.bsky.social',
    displayName: 'Demo Member',
    async getProfile() { return profile },
    async saveProfile(p) { profile = p; localStorage.setItem('g2g-demo-profile', JSON.stringify(p)) },
    async saveWeeks() {},
    async createTeam(team) {
      const uri = `at://${did}/io.github.911idonotcode.grittogrowler.team/t${Date.now().toString(36)}`
      teams.set(uri, team)
      return uri
    },
    async loadTeam(uri) { return teams.get(uri) ?? null },
    async loadTeammates(mine, r) {
      const want = new Set(mine)
      return others
        .map((m) => ({ ...m, teams: effectiveTeams(m.did, { teams: m.teams }, r).filter((t) => want.has(t)) }))
        .filter((m) => m.teams.length)
    },
    async loadEveryone(r) { return others.map((m) => ({ ...m, teams: effectiveTeams(m.did, { teams: m.teams }, r) })) },
    async loadRoster() { return roster },
    async saveRoster(r) { roster = r },
    async deleteAll() { profile = null; localStorage.removeItem('g2g-demo-profile') },
    async signOut() {},
  }
}
