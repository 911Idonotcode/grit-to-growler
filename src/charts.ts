import { addDays, costOf, drinkById, tabFor, weekStart, type State } from './data'

// Small inline-SVG charts for the home screen. One series each (amber), so no legend:
// the card title names it. Every point/bar is a tap/hover target whose details show
// in the readout line under the chart (data-a="chart-pt", data-tip="…").

const fmt = (n: number) => Math.round(n).toLocaleString()
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

/** This week: calories adding up day by day, with a dashed line at each drink earned. */
export function weekProgressChart(s: State, now = new Date()): string {
  const p = s.profile!
  const start = weekStart(now)
  const today = (now.getDay() + 6) % 7
  const cost = costOf(p)
  const drink = drinkById(p.drink)
  const perDay = DAYS.map((_, i) => {
    const a = addDays(start, i).getTime()
    const b = addDays(start, i + 1).getTime()
    return s.workouts.filter((w) => { const t = new Date(w.at).getTime(); return t >= a && t < b }).reduce((n, w) => n + w.kcal, 0)
  })
  const cum: number[] = []
  perDay.reduce((n, k, i) => (cum[i] = n + k), 0)
  const total = cum[today]

  const W = 320, H = 168, L = 8, R = 44, T = 12, B = 136
  const maxY = Math.max(total, cost) * 1.12
  const x = (i: number) => L + 10 + (i * (W - L - R - 20)) / 6
  const y = (v: number) => B - (v / maxY) * (B - T)

  // Dashed line + label for each drink threshold (thin out labels if there are many).
  const n = Math.floor(maxY / cost)
  const every = Math.ceil(n / 5)
  let guides = ''
  for (let k = 1; k <= n; k++) {
    const yy = y(k * cost)
    const reached = total >= k * cost
    guides += `<line x1="${L}" x2="${W - R + 6}" y1="${yy}" y2="${yy}" class="ch-guide${reached ? ' hit' : ''}"/>`
    if (k % every === 0 || k === n) guides += `<text x="${W - R + 10}" y="${yy + 4}" class="ch-lbl${reached ? ' strong' : ''}">🍺 ${k}</text>`
  }

  const pts = cum.slice(0, today + 1).map((v, i) => [x(i), y(v)] as const)
  const line = pts.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)} ${py.toFixed(1)}`).join(' ')
  const area = `${line} L${pts[pts.length - 1][0].toFixed(1)} ${B} L${pts[0][0].toFixed(1)} ${B} Z`

  const dots = pts.map(([px, py], i) => `<circle cx="${px}" cy="${py}" r="${i === today ? 6 : 4.5}" class="ch-dot${i === today ? ' today' : ''}"/>`).join('')
  const hits = DAYS.map((d, i) => {
    const tip = i > today
      ? `${d}: still to come`
      : `${d}: ${fmt(perDay[i])} cal that day · ${fmt(cum[i])} this week · ${Math.floor(cum[i] / cost)} ${Math.floor(cum[i] / cost) === 1 ? drink.name.toLowerCase() : drink.plural.toLowerCase()} earned`
    return `<rect x="${x(i) - 20}" y="0" width="40" height="${H}" class="ch-hit" data-a="chart-pt" data-tip="${esc(tip)}"><title>${esc(tip)}</title></rect>`
  }).join('')
  const xl = DAYS.map((d, i) => `<text x="${x(i)}" y="${B + 20}" text-anchor="middle" class="ch-lbl${i === today ? ' strong' : ''}${i > today ? ' faint' : ''}">${d[0]}</text>`).join('')

  const next = cost - (total % cost)
  return `<figure class="chart" aria-label="Calories burned this week, adding up each day">
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-hidden="true">
      ${guides}
      <line x1="${L}" x2="${W - R + 6}" y1="${B}" y2="${B}" class="ch-base"/>
      <path d="${area}" class="ch-area"/>
      <path d="${line}" class="ch-line"/>
      ${dots}${xl}${hits}
    </svg>
    <figcaption class="chart-readout" aria-live="polite">${fmt(total)} calories so far · ${fmt(next)} to your next ${esc(drink.name.toLowerCase())}</figcaption>
  </figure>`
}

/** Past weeks: drinks earned per week (up to 8), this week shown lighter because it isn't over. */
export function pastWeeksChart(s: State, now = new Date()): string {
  const p = s.profile!
  const thisWk = weekStart(now)
  const first = addDays(weekStart(new Date(s.onboardedAt!)), -7)
  const weeks: Date[] = []
  for (let i = 7; i >= 0; i--) {
    const w = addDays(thisWk, -7 * i)
    if (w.getTime() >= first.getTime()) weeks.push(w)
  }
  const data = weeks.map((w) => ({ w, t: tabFor(s, w), current: w.getTime() === thisWk.getTime() }))
  const drink = drinkById(p.drink)

  const W = 320, H = 168, L = 8, R = 8, T = 22, B = 136
  const maxV = Math.max(1, ...data.map((d) => d.t.earned))
  const slot = (W - L - R) / Math.max(data.length, 4)
  const bw = Math.min(30, slot - 10)
  const x0 = L + (W - L - R - slot * data.length) / 2
  const best = data.reduce((bi, d, i) => (d.t.earned > data[bi].t.earned ? i : bi), 0)
  const label = (w: Date) => w.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

  const bars = data.map((d, i) => {
    const cx = x0 + slot * i + slot / 2
    const h = Math.max(d.t.earned ? 4 : 0, (d.t.earned / maxV) * (B - T))
    const top = B - h
    const r = Math.min(4, h / 2)
    const path = h
      ? `M${cx - bw / 2} ${B} V${top + r} Q${cx - bw / 2} ${top} ${cx - bw / 2 + r} ${top} H${cx + bw / 2 - r} Q${cx + bw / 2} ${top} ${cx + bw / 2} ${top + r} V${B} Z`
      : ''
    const tip = `${d.current ? 'This week (so far)' : `Week of ${label(d.w)}`}: ${d.t.earned} ${d.t.earned === 1 ? drink.name.toLowerCase() : drink.plural.toLowerCase()} earned · ${d.t.enjoyed} enjoyed · ${fmt(d.t.kcal)} cal`
    const showVal = d.current || i === best
    return `${path ? `<path d="${path}" class="ch-bar${d.current ? ' current' : ''}"/>` : `<line x1="${cx - bw / 2}" x2="${cx + bw / 2}" y1="${B - 1}" y2="${B - 1}" class="ch-zero"/>`}
      ${showVal ? `<text x="${cx}" y="${top - 6}" text-anchor="middle" class="ch-val">${d.t.earned}</text>` : ''}
      ${d.current || (data.length - 1 - i) % 2 === 0 || data.length <= 4 ? `<text x="${cx}" y="${B + 18}" text-anchor="middle" class="ch-lbl${d.current ? ' strong' : ''}">${d.current ? 'Now' : label(d.w)}</text>` : ''}
      <rect x="${cx - slot / 2}" y="0" width="${slot}" height="${H}" class="ch-hit" data-a="chart-pt" data-tip="${esc(tip)}"><title>${esc(tip)}</title></rect>`
  }).join('')

  const lastFull = data.filter((d) => !d.current).pop()
  return `<figure class="chart" aria-label="Drinks earned each week">
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-hidden="true">
      <line x1="${L}" x2="${W - R}" y1="${B}" y2="${B}" class="ch-base"/>
      ${bars}
    </svg>
    <figcaption class="chart-readout" aria-live="polite">${lastFull ? `Last week: ${lastFull.t.earned} earned · ${lastFull.t.enjoyed} enjoyed` : 'Tap a bar for details'}</figcaption>
  </figure>`
}
