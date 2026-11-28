import { APP_NAME, HOST_HANDLE } from './config'
import { addDays, dayKey, weekStart, weekStats, type State } from './data'
import {
  boardName, effectiveTeams, isOrganizerHandle, shortName, isRemoved, memberStats, rosterSet, teamCode,
  type Backend, type Member, type PubProfile, type Roster, type Team,
} from './social'
import { attachHandleTypeahead } from './typeahead'

const esc = (s: unknown) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const fmt = (n: number) => Math.round(n).toLocaleString()

const TEAM_KEY = 'g2g:board-team'
const PERIOD_KEY = 'g2g:board-period'
export const INVITE_KEY = 'g2g:pending-invite'

interface Ctx {
  be: Backend
  isDemo: boolean
  getState: () => State
  pub: PubProfile
  roster: Roster
  toast: (msg: string) => void
  rerender: () => void
}
let ctx: Ctx
export function initSocial(c: Ctx) {
  ctx = c
}

const store = {
  get: (k: string) => { try { return localStorage.getItem(k) } catch { return null } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* ignore */ } },
  del: (k: string) => { try { localStorage.removeItem(k) } catch { /* ignore */ } },
}

/** Leaderboard name for Settings. */
export const nicknameInfo = () => ({ nickname: ctx?.pub.nickname ?? '', suggested: shortName(ctx?.pub.name || ctx?.be.displayName || '') })
export async function saveNickname(v: string) {
  const next = { ...ctx.pub, nickname: v.trim().slice(0, 20) || undefined }
  await ctx.be.saveProfile(next)
  ctx.pub = next
  members = null
}

export const myTeams = () => effectiveTeams(ctx.be.did, ctx.pub, ctx.roster)
export const isOrganizer = () => isOrganizerHandle(ctx.be.handle)

// ── team names ──
const teamInfo = new Map<string, Team | null>()
async function getTeam(uri: string) {
  if (!teamInfo.has(uri)) teamInfo.set(uri, await ctx.be.loadTeam(uri))
  return teamInfo.get(uri) ?? null
}
const teamLabel = (uri: string) => {
  const t = teamInfo.get(uri)
  return t ? `${t.emoji} ${t.name}` : 'Team'
}

// ── syncing weekly totals (only weeks that changed) ──
let syncTimer: number | undefined
export function syncWeeks() {
  clearTimeout(syncTimer)
  syncTimer = window.setTimeout(async () => {
    const key = `g2g:synced:${ctx.be.did}`
    const done: Record<string, string> = JSON.parse(store.get(key) || '{}')
    const now = new Date().toISOString()
    const changed = weekStats(ctx.getState()).filter((w) => done[w.weekStart] !== JSON.stringify(w))
    if (!changed.length) return
    try {
      await ctx.be.saveWeeks(changed.map((w) => ({ ...w, updatedAt: now })))
      for (const w of changed) done[w.weekStart] = JSON.stringify(w)
      store.set(key, JSON.stringify(done))
      members = null
    } catch (e) {
      console.warn('Week sync failed; will retry on the next change', e)
    }
  }, 800)
}

function selfMember(): Member {
  return {
    did: ctx.be.did,
    handle: ctx.be.handle,
    name: ctx.pub.name || ctx.be.displayName || 'You',
    nickname: ctx.pub.nickname,
    teams: myTeams(),
    weeks: weekStats(ctx.getState()).map((w) => ({ ...w, updatedAt: '' })),
    hidden: ctx.pub.showOnBoard === false,
    isYou: true,
  }
}

// ── memberships ──
async function setMembership(uri: string, join: boolean) {
  const teams = ctx.pub.teams ?? []
  const left = ctx.pub.leftTeams ?? []
  const next: PubProfile = {
    ...ctx.pub,
    teams: join ? [...new Set([...teams, uri])] : teams.filter((t) => t !== uri),
    leftTeams: join ? left.filter((t) => t !== uri) : [...new Set([...left, uri])],
  }
  await ctx.be.saveProfile(next)
  ctx.pub = next
  members = null
}

// ── leaderboard ──
let members: Member[] | null = null
let membersAt = 0
let membersError = false

async function teammates(): Promise<Member[]> {
  if (members && Date.now() - membersAt < 60_000) return members
  try {
    members = await ctx.be.loadTeammates(myTeams(), ctx.roster)
    membersError = false
  } catch (e) {
    console.error(e)
    members = []
    membersError = true
  }
  membersAt = Date.now()
  return members
}

const avatar = (m: Member) =>
  m.avatar ? `<img class="av" src="${esc(m.avatar)}" alt="" />` : `<span class="av">${esc((m.name || '?')[0].toUpperCase())}</span>`

export function boardHTML() {
  return `<div id="board"><div class="loading-row"><span class="spinner"></span> Loading teams…</div></div>`
}

export async function mountBoard() {
  const el = document.getElementById('board')
  if (!el) return
  const teams = myTeams()
  await Promise.all(teams.map(getTeam))
  if (!document.body.contains(el)) return

  if (!teams.length) {
    el.innerHTML = `<div class="card" style="text-align:center">
      <div style="font-size:54px">🏆</div>
      <h2>Leaderboards are for teams</h2>
      <p class="muted" style="margin:6px 0 16px">Start a team and send the invite link to friends or coworkers. Got a link from someone? Just open it to join.</p>
      <button class="cta" data-b="new-team">Start a team</button>
    </div>
    ${privacyNote()}`
    return bind(el)
  }

  let sel = store.get(TEAM_KEY) || ''
  if (!teams.includes(sel)) sel = teams[0]
  const period = store.get(PERIOD_KEY) === 'all' ? 'all' : 'week'

  el.innerHTML = `
    <div class="chips" role="tablist">${teams.map((t) => `<button class="chip${t === sel ? ' on' : ''}" data-b="pick-team" data-v="${esc(t)}" role="tab" aria-selected="${t === sel}">${esc(teamLabel(t))}</button>`).join('')}
      <button class="chip" data-b="new-team">＋ New team</button></div>
    <div class="seg" style="grid-template-columns:1fr 1fr">
      <button class="${period === 'week' ? 'on' : ''}" data-b="period" data-v="week">This week</button>
      <button class="${period === 'all' ? 'on' : ''}" data-b="period" data-v="all">All time</button>
    </div>
    <div class="card board-card"><div class="loading-row"><span class="spinner"></span> Loading leaderboard…</div></div>
    <div class="actions">
      <button class="cta" data-b="invite" data-v="${esc(sel)}">📨 Invite</button>
      <button class="cta alt" data-b="leave" data-v="${esc(sel)}">Leave team</button>
    </div>
    <label class="toggle"><input type="checkbox" data-b="show" ${ctx.pub.showOnBoard === false ? '' : 'checked'} /> <span>Show me on my teams' leaderboards</span></label>
    ${privacyNote()}`
  bind(el)

  const list = await teammates()
  if (!document.body.contains(el)) return
  const now = new Date()
  const thisWeek = dayKey(weekStart(now))
  const lastWeek = dayKey(addDays(weekStart(now), -7))
  const rows = [selfMember(), ...list]
    .filter((m) => (m.isYou ? !m.hidden : true) && m.teams.includes(sel))
    .map((m) => ({ m, s: memberStats(m, thisWeek, lastWeek) }))
    .map((r) => ({ ...r, kcal: period === 'week' ? r.s.weekKcal : r.s.totalKcal, workouts: period === 'week' ? r.s.weekWorkouts : r.s.totalWorkouts, earned: period === 'week' ? r.s.weekEarned : r.s.totalEarned }))
    .sort((a, b) => b.kcal - a.kcal || b.s.streak - a.s.streak || a.m.name.localeCompare(b.m.name))
  const medal = (i: number) => ['🥇', '🥈', '🥉'][i] ?? String(i + 1)
  const card = el.querySelector('.board-card')!
  card.innerHTML = `
    <div class="board-head"><span>${rows.length} ${rows.length === 1 ? 'member' : 'members'}</span><span>Earned</span><span>Calories</span></div>
    <ol class="board">${rows.map((r, i) => `<li class="${r.m.isYou ? 'you' : ''}">
      <span class="rank">${medal(i)}</span>${avatar(r.m)}
      <span class="who"><b>${esc(boardName(r.m))}</b><small>${r.s.streak ? `🔥${r.s.streak} · ` : ''}${r.workouts} workout${r.workouts === 1 ? '' : 's'}</small></span>
      <span class="earned" title="Drinks earned">🍺 ${r.earned}</span>
      <span class="kcal">${fmt(r.kcal)}</span></li>`).join('')}</ol>
    ${rows.length <= 1 ? '<p class="muted center">Just you so far. Send the invite link to bring people in!</p>' : ''}
    ${ctx.pub.showOnBoard === false ? '<p class="muted center">You’re hidden from team leaderboards.</p>' : ''}
    ${membersError ? '<p class="muted center">Couldn’t reach everyone right now. Showing what we could.</p>' : ''}`
}

const privacyNote = () =>
  `<p class="disclaimer">Ranked by calories burned. 🔥 = week streak. <b>Drinks earned</b> are what each person's workouts unlocked at their own burn level. Teammates see your first name and last initial (or nickname), calories, workouts, drinks earned and week streak. <b>The drinks you actually have are never shared.</b> They stay on this device.</p>`

function bind(el: HTMLElement) {
  el.onclick = async (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-b]')
    if (!b) return
    const v = b.dataset.v ?? ''
    switch (b.dataset.b) {
      case 'pick-team': store.set(TEAM_KEY, v); return mountBoard()
      case 'period': store.set(PERIOD_KEY, v); return mountBoard()
      case 'new-team': return openNewTeam()
      case 'invite': return openInvite(v)
      case 'leave':
        if (!confirm(`Leave ${teamLabel(v)}? You can rejoin anytime with the invite link.`)) return
        await busy(b as HTMLButtonElement, 'Leaving…', async () => {
          await setMembership(v, false)
          ctx.toast('You left the team')
          mountBoard()
        })
        return
    }
  }
  el.onchange = async (e) => {
    const input = e.target as HTMLInputElement
    if (input.dataset.b !== 'show') return
    const next = { ...ctx.pub, showOnBoard: input.checked }
    try {
      await ctx.be.saveProfile(next)
      ctx.pub = next
      mountBoard()
    } catch {
      input.checked = !input.checked
      ctx.toast('Couldn’t save that. Try again.')
    }
  }
}

async function busy(btn: HTMLButtonElement, label: string, fn: () => Promise<void>) {
  const old = btn.innerHTML
  btn.disabled = true
  btn.textContent = label
  try {
    await fn()
  } catch (e) {
    console.error(e)
    ctx.toast('Something went wrong. Try again.')
  } finally {
    if (document.body.contains(btn)) {
      btn.disabled = false
      btn.innerHTML = old
    }
  }
}

// ── overlay sheets ──
function openSheet(html: string, onMount?: (el: HTMLElement) => void) {
  closeSheet()
  const wrap = document.createElement('div')
  wrap.className = 'sheet-wrap social'
  wrap.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><button class="icon-btn close" data-close aria-label="Close">✕</button>${html}</div>`
  wrap.addEventListener('click', (e) => {
    if (e.target === wrap || (e.target as HTMLElement).closest('[data-close]')) closeSheet()
  })
  document.body.appendChild(wrap)
  onMount?.(wrap.querySelector('.sheet')!)
  wrap.querySelector<HTMLElement>('input, button:not(.close)')?.focus({ preventScroll: true })
}
export function closeSheet() {
  document.querySelectorAll('.sheet-wrap.social').forEach((s) => s.remove())
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeSheet()
})

const TEAM_EMOJI = ['🍺', '🔥', '🏃', '🚴', '🏋️', '🥾', '🏆', '⚡', '🍻', '🌲']

function openNewTeam() {
  openSheet(`<h2>Start a team</h2>
    <p class="muted">Pick a name, then send the invite link. Anyone with the link can join.</p>
    <form class="new-team" novalidate>
      <div class="field"><label for="tname">Team name</label><input class="input" id="tname" name="name" maxlength="40" placeholder="e.g. Hops & Hills" required /></div>
      <p class="lbl">Pick an emoji</p>
      <div class="emoji-pick">${TEAM_EMOJI.map((e, i) => `<label><input type="radio" name="emoji" value="${e}" ${i === 0 ? 'checked' : ''}/><span>${e}</span></label>`).join('')}</div>
      <p class="error" hidden></p>
      <button class="cta" type="submit">Create team</button>
    </form>`,
  (el) => {
    const form = el.querySelector<HTMLFormElement>('form')!
    form.addEventListener('submit', (e) => {
      e.preventDefault()
      const fd = new FormData(form)
      const name = String(fd.get('name') ?? '').trim()
      if (!name) {
        const err = form.querySelector<HTMLElement>('.error')!
        err.textContent = 'Give your team a name.'
        err.hidden = false
        return
      }
      const team: Team = { name, emoji: String(fd.get('emoji') || '🍺'), createdAt: new Date().toISOString() }
      busy(form.querySelector('button[type=submit]')!, 'Creating…', async () => {
        const uri = await ctx.be.createTeam(team)
        teamInfo.set(uri, team)
        await setMembership(uri, true)
        store.set(TEAM_KEY, uri)
        mountBoard()
        openInvite(uri, true)
      })
    })
  })
}

const siteUrl = () => location.origin + location.pathname

function openInvite(uri: string, justCreated = false) {
  const link = `${siteUrl()}?team=${encodeURIComponent(teamCode(uri))}`
  const label = teamLabel(uri)
  const text = `Join my team ${label} on ${APP_NAME}! Sweat first, sip later. 🍻`
  openSheet(`${justCreated ? '<p class="eyebrow">Team created 🎉</p>' : ''}
    <h2>Invite to ${esc(label)}</h2>
    <p class="muted">Anyone who opens this link and signs in with Bluesky joins the team.</p>
    <div class="field"><label for="ilink">Invite link</label><input class="input link-box" id="ilink" readonly value="${esc(link)}" /></div>
    ${'share' in navigator ? '<button class="cta" data-share>📨 Share invite</button>' : ''}
    <button class="cta alt" data-post>Post it on Bluesky 🦋</button>
    <button class="ghost" data-copy>Copy link</button>`,
  (el) => {
    const box = el.querySelector<HTMLInputElement>('.link-box')!
    box.addEventListener('focus', () => box.select())
    el.querySelector('[data-copy]')!.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(link)
        ctx.toast('Invite link copied 📋')
      } catch {
        box.select()
      }
    })
    el.querySelector('[data-post]')!.addEventListener('click', () =>
      open(`https://bsky.app/intent/compose?text=${encodeURIComponent(`${text}\n${link}`)}`, '_blank', 'noopener'))
    el.querySelector('[data-share]')?.addEventListener('click', () => navigator.share({ title: `Join ${label}`, text, url: link }).catch(() => {}))
  })
}

// ── invite links: ?team=… is remembered through the Bluesky sign-in round trip ──
export function captureInvite() {
  const params = new URLSearchParams(location.search)
  const code = params.get('team')
  if (!code) return
  const i = code.indexOf('~')
  if (i > 0) store.set(INVITE_KEY, code)
  params.delete('team')
  const q = params.toString()
  history.replaceState(null, '', location.pathname + (q ? `?${q}` : '') + location.hash)
}

export async function pendingInviteTeam(): Promise<Team | null> {
  const { teamUri } = await import('./social')
  const code = store.get(INVITE_KEY)
  const uri = code ? teamUri(code) : null
  if (!uri || !ctx) return null
  return getTeam(uri)
}

export async function maybeAcceptInvite() {
  const { teamUri } = await import('./social')
  const code = store.get(INVITE_KEY)
  if (!code || document.querySelector('.sheet-wrap')) return
  store.del(INVITE_KEY)
  const uri = teamUri(code)
  if (!uri) return
  const team = await getTeam(uri)
  if (isRemoved(ctx.roster, ctx.be.did, uri)) {
    return openSheet(`<p class="eyebrow">Team invite</p><h2>Can't join ${team ? esc(team.emoji + ' ' + team.name) : 'this team'}</h2>
      <p>The organizer has removed you from this team. If you think that's a mistake, reach out to @${esc(HOST_HANDLE)}.</p>
      <button class="cta" data-close>OK</button>`)
  }
  if (myTeams().includes(uri)) {
    store.set(TEAM_KEY, uri)
    return ctx.toast(`You're already on ${teamLabel(uri)} 👍`)
  }
  if (!team) return ctx.toast('That team invite link doesn’t work anymore.')
  openSheet(`<p class="eyebrow">Team invite</p>
    <h2>Join ${esc(team.emoji)} ${esc(team.name)}?</h2>
    <p>Your teammates will see your first name and last initial (or nickname), calories burned, drinks earned, workouts and week streak. Never your drinks. You can leave anytime.</p>
    <button class="cta" data-join>Join the team</button>
    <button class="ghost" data-close>Not now</button>`,
  (el) => {
    el.querySelector<HTMLButtonElement>('[data-join]')!.addEventListener('click', (e) =>
      busy(e.currentTarget as HTMLButtonElement, 'Joining…', async () => {
        await setMembership(uri, true)
        store.set(TEAM_KEY, uri)
        closeSheet()
        ctx.toast(`Welcome to ${team.emoji} ${team.name}! 🎉`)
        ctx.rerender()
      }))
  })
}

// ── admin overview (same as the advent calendar) ──
export async function openAdmin() {
  openSheet(`<p class="eyebrow">Admin · only admins see this</p><h2>Everyone</h2>
    <div class="admin-body"><div class="loading-row"><span class="spinner"></span> Counting everyone…</div></div>`,
  async (el) => {
    const body = el.querySelector<HTMLElement>('.admin-body')!
    let everyone: Member[]
    try {
      everyone = [selfMember(), ...(await ctx.be.loadEveryone(ctx.roster))]
      everyone[0].teams = myTeams()
    } catch (e) {
      console.error(e)
      body.innerHTML = '<p class="error">Couldn’t load participants right now. Try again in a minute.</p>'
      return
    }
    const allTeams = [...new Set([...everyone.flatMap((m) => m.teams), ...ctx.roster.add.map((e) => e.team), ...(ctx.pub.teams ?? [])])]
    await Promise.all(allTeams.map(getTeam))
    const label = (t: string) => (teamInfo.get(t) ? teamLabel(t) : 'Deleted team')
    const now = new Date()
    const thisWeek = dayKey(weekStart(now))
    const lastWeek = dayKey(addDays(weekStart(now), -7))
    const st = new Map(everyone.map((m) => [m.did, memberStats(m, thisWeek, lastWeek)]))
    const sum = (f: (s: ReturnType<typeof memberStats>) => number, list = everyone) => list.reduce((n, m) => n + f(st.get(m.did)!), 0)
    const solo = everyone.filter((m) => !m.teams.length)
    const teamRows = allTeams
      .map((t) => ({ t, list: everyone.filter((m) => m.teams.includes(t)) }))
      .sort((a, b) => b.list.length - a.list.length || label(a.t).localeCompare(label(b.t)))
    const canEdit = isOrganizer() || ctx.isDemo

    body.innerHTML = `
      <div class="admin-tiles">
        <div><b>${everyone.length}</b><span>Participants</span></div>
        <div><b>${everyone.length - solo.length}</b><span>On a team</span></div>
        <div><b>${solo.length}</b><span>Solo</span></div>
        <div><b>${allTeams.length}</b><span>Teams</span></div>
        <div><b>${fmt(sum((s) => s.weekKcal))}</b><span>Calories this week</span></div>
        <div><b>${fmt(sum((s) => s.totalKcal))}</b><span>Calories all time</span></div>
        <div><b>${fmt(sum((s) => s.weekWorkouts))}</b><span>Workouts this week</span></div>
        <div><b>${fmt(sum((s) => s.weekEarned))}</b><span>Drinks earned this week</span></div>
        <div><b>${fmt(sum((s) => s.totalEarned))}</b><span>Drinks earned all time</span></div>
      </div>

      ${canEdit ? `<h3 class="admin-h">Look up a person</h3>
      <form class="lookup" novalidate>
        <div class="field"><label for="lk">Bluesky handle</label><input class="input" id="lk" name="handle" placeholder="name.bsky.social" autocomplete="off" /></div>
        ${allTeams.length ? `<div class="field"><label for="lkt">Team</label><select class="input" id="lkt" name="team">${allTeams.map((t) => `<option value="${esc(t)}">${esc(label(t))}</option>`).join('')}</select></div>` : ''}
        <p class="error" hidden></p>
        <div class="row"><button class="cta alt" type="button" data-find>Find</button>${allTeams.length ? '<button class="cta" type="submit">Add to team</button>' : ''}</div>
        <div class="lookup-result"></div>
      </form>` : ''}

      <h3 class="admin-h">Teams</h3>
      <div class="admin-table-wrap"><table class="admin-table">
        <thead><tr><th>Team</th><th>Members</th><th>Cal this week</th><th>Cal all time</th><th>Earned this week</th><th>Earned all time</th></tr></thead>
        <tbody>${teamRows.map(({ t, list }) => `<tr><td>${esc(label(t))}</td><td>${list.length}</td><td>${fmt(sum((s) => s.weekKcal, list))}</td><td>${fmt(sum((s) => s.totalKcal, list))}</td><td>${fmt(sum((s) => s.weekEarned, list))}</td><td>${fmt(sum((s) => s.totalEarned, list))}</td></tr>`).join('')}
        <tr class="muted"><td>Solo (no team)</td><td>${solo.length}</td><td>${fmt(sum((s) => s.weekKcal, solo))}</td><td>${fmt(sum((s) => s.totalKcal, solo))}</td><td>${fmt(sum((s) => s.weekEarned, solo))}</td><td>${fmt(sum((s) => s.totalEarned, solo))}</td></tr></tbody>
      </table></div>

      <h3 class="admin-h">Participants</h3>
      <input class="input admin-search" type="search" placeholder="Search name, handle or team" aria-label="Search participants" />
      <div class="admin-table-wrap"><table class="admin-table people">
        <thead><tr><th>Name</th><th>Teams</th><th>Cal this week</th><th>Cal all time</th><th>Earned this week</th><th>Earned all time</th><th>Streak</th><th></th></tr></thead>
        <tbody>${everyone.map((m) => {
          const s = st.get(m.did)!
          return `<tr data-q="${esc((m.name + ' ' + m.handle + ' ' + m.teams.map(label).join(' ')).toLowerCase())}">
            <td><b>${esc(m.name)}</b>${m.isYou ? ' (you)' : ''}${m.nickname ? `<br/><span class="muted">“${esc(m.nickname)}” on boards</span>` : ''}${m.handle ? `<br/><a href="https://bsky.app/profile/${esc(m.handle)}" target="_blank" rel="noopener">@${esc(m.handle)}</a>` : ''}${m.hidden ? '<br/><span class="muted">hidden from boards</span>' : ''}</td>
            <td>${m.teams.length ? m.teams.map((t) => esc(label(t))).join('<br/>') : '<span class="muted">Solo</span>'}</td>
            <td>${fmt(s.weekKcal)}</td><td>${fmt(s.totalKcal)}</td><td>${s.weekEarned}</td><td>${s.totalEarned}</td><td>${s.streak ? `🔥 ${s.streak}` : '–'}</td>
            <td>${canEdit ? `<button class="mini" data-edit="${esc(m.did)}">Edit teams</button>` : ''}</td></tr>`
        }).join('')}</tbody>
      </table></div>
      <button class="cta alt" data-csv>Download CSV</button>
      <p class="muted small">Includes everyone with a ${esc(APP_NAME)} profile, even people who hide from leaderboards. Drinks earned are shown; drinks people actually had are never shared, so they're not here. Updated when you open this.</p>`

    body.querySelectorAll<HTMLElement>('[data-edit]').forEach((b) =>
      b.addEventListener('click', () => editMemberTeams(everyone.find((m) => m.did === b.dataset.edit)!, allTeams)))
    const search = body.querySelector<HTMLInputElement>('.admin-search')!
    search.addEventListener('input', () => {
      const q = search.value.trim().toLowerCase()
      body.querySelectorAll<HTMLElement>('.people tbody tr').forEach((tr) => (tr.hidden = !!q && !tr.dataset.q!.includes(q)))
    })
    body.querySelector('[data-csv]')!.addEventListener('click', () => {
      const cell = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`
      const lines = [
        ['Name', 'Handle', 'Teams', 'Calories this week', 'Calories all time', 'Workouts all time', 'Drinks earned this week', 'Drinks earned all time', 'Week streak', 'Hidden from boards'].map(cell).join(','),
        ...everyone.map((m) => {
          const s = st.get(m.did)!
          return [m.name, m.handle ? '@' + m.handle : '', m.teams.map(label).join('; ') || 'Solo', s.weekKcal, s.totalKcal, s.totalWorkouts, s.weekEarned, s.totalEarned, s.streak, m.hidden ? 'yes' : 'no'].map(cell).join(',')
        }),
      ]
      const a = document.createElement('a')
      a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }))
      a.download = `grit-to-growler-participants-${new Date().toISOString().slice(0, 10)}.csv`
      a.click()
    })

    const lookup = body.querySelector<HTMLFormElement>('form.lookup')
    if (lookup) bindLookup(lookup, everyone, label)
  })
}

/** Admin user look-up: find any Bluesky account, see whether they're participating, and add them to a team. */
function bindLookup(form: HTMLFormElement, everyone: Member[], label: (t: string) => string) {
  const input = form.querySelector<HTMLInputElement>('input[name=handle]')!
  attachHandleTypeahead(input)
  const out = form.querySelector<HTMLElement>('.lookup-result')!
  const err = form.querySelector<HTMLElement>('.error')!
  const showErr = (m: string) => { err.textContent = m; err.hidden = false }

  async function resolve(): Promise<{ did: string; handle: string; name: string } | null> {
    err.hidden = true
    const handle = input.value.trim().replace(/^@/, '').toLowerCase()
    if (!handle) { showErr('Type a Bluesky handle.'); return null }
    const known = everyone.find((m) => m.handle.toLowerCase() === handle)
    if (known) return known
    if (ctx.isDemo) return { did: `did:plc:demo-${handle.split('.')[0]}`, handle, name: handle.split('.')[0] }
    try {
      const r = await fetch(`https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=${encodeURIComponent(handle)}`)
      if (!r.ok) throw new Error(String(r.status))
      const p = await r.json()
      return { did: p.did, handle: p.handle, name: p.displayName || p.handle }
    } catch {
      showErr(`Couldn't find “${handle}”. Check the spelling.`)
      return null
    }
  }

  const describe = (who: { did: string; handle: string; name: string }) => {
    const m = everyone.find((x) => x.did === who.did)
    out.innerHTML = m
      ? `<p><b>${esc(m.name)}</b> (@${esc(who.handle)}) is participating. Teams: ${m.teams.length ? m.teams.map((t) => esc(label(t))).join(', ') : 'Solo'}.</p>`
      : `<p><b>${esc(who.name)}</b> (@${esc(who.handle)}) hasn't signed in to ${esc(APP_NAME)} yet. If you add them to a team, they'll be on it as soon as they sign in.</p>`
  }

  form.querySelector('[data-find]')!.addEventListener('click', async () => {
    const who = await resolve()
    if (who) describe(who)
  })
  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    const who = await resolve()
    const team = String(new FormData(form).get('team') || '')
    if (!who || !team) return
    await busy(form.querySelector('button[type=submit]')!, 'Adding…', async () => {
      const next = rosterSet(ctx.roster, who.did, team, true)
      await ctx.be.saveRoster(next)
      ctx.roster = next
      members = null
      describe(who)
      ctx.toast(`Added @${who.handle} to ${label(team)} ✅`)
    })
  })
}

function editMemberTeams(m: Member, allTeams: string[]) {
  const label = (t: string) => (teamInfo.get(t) ? teamLabel(t) : 'Deleted team')
  openSheet(`<p class="eyebrow">Admin · edit teams</p>
    <h2>${esc(m.name)}</h2>
    ${m.handle ? `<p class="muted">@${esc(m.handle)}</p>` : ''}
    ${allTeams.length ? `<form class="edit-teams">
      ${allTeams.map((t) => `<label class="toggle"><input type="checkbox" name="team" value="${esc(t)}" ${m.teams.includes(t) ? 'checked' : ''} />
        <span>${esc(label(t))}${isRemoved(ctx.roster, m.did, t) ? ' <em class="muted">removed by you</em>' : ''}</span></label>`).join('')}
      <p class="muted small">Adding someone puts them on that team's leaderboard. Removing them takes them off and stops them rejoining with the invite link. They're not notified.</p>
      <button class="cta" type="submit">Save</button>
    </form>` : '<p>No teams exist yet.</p>'}
    <button class="ghost" data-back>Back to Admin</button>`,
  (el) => {
    el.querySelector('[data-back]')!.addEventListener('click', openAdmin)
    const form = el.querySelector<HTMLFormElement>('form.edit-teams')
    form?.addEventListener('submit', (e) => {
      e.preventDefault()
      const want = new Set(new FormData(form).getAll('team').map(String))
      let next = ctx.roster
      for (const t of allTeams) if (want.has(t) !== m.teams.includes(t)) next = rosterSet(next, m.did, t, want.has(t))
      if (next === ctx.roster) return openAdmin()
      busy(form.querySelector('button[type=submit]')!, 'Saving…', async () => {
        await ctx.be.saveRoster(next)
        ctx.roster = next
        members = null
        ctx.toast('Teams updated ✅')
        openAdmin()
      })
    })
  })
}
