// Pure drawing and classifying: no engine calls, so it tests without a session.

export const STATIONS = {
  files: { deg: -90, label: 'Files', light: '#2f6fe0', dark: '#7aa7ff' },
  shell: { deg: -30, label: 'Shell', light: '#c8670f', dark: '#f0a860' },
  git: { deg: 30, label: 'Git', light: '#7a4fd0', dark: '#b39cff' },
  web: { deg: 90, label: 'Web', light: '#d42a7b', dark: '#f27ba5' },
  mcp: { deg: 150, label: 'MCP', light: '#0f8f7a', dark: '#4cc9b0' },
  skills: { deg: 210, label: 'Skills', light: '#5b8f0c', dark: '#a6cf6b' },
} as const

export type Station = keyof typeof STATIONS
/** Where a call happens: a station, or `claude` for work with no station. */
export type Place = Station | 'claude'

export type MapAgent = {
  id: string
  /** Its number in the list, drawn in its node. */
  no: number
  label: string
  status: 'run' | 'wait' | 'done' | 'fail'
  /** Milliseconds since it started: a new agent fades in, the rest stand still. */
  age: number
  /** The station it uses now, lit while `isBusy`. */
  at?: Station
  isBusy: boolean
}

export type Scene = {
  agents: MapAgent[]
  selected?: string
  /** The main conversation's own station, lit while `mainBusy`. */
  mainAt?: Station
  mainBusy: boolean
  /** The clock, so a redrawn map picks up its animations where they were. */
  now: number
}

export const MAP_W = 480
export const MAP_H = 300
const CX = 240
const CY = 150
const INNER = 72
const OUTER = 124
const CLAUDE_R = 27
const NODE_R = 15
const FLOW_MS = 900
const PULSE_MS = 2400
export const ENTER_MS = 700

/** Agents past this many are in the list only: the ring has no room. */
export const MAX_ON_MAP = 12

const FILE_TOOLS = ['Read', 'Edit', 'Write', 'NotebookEdit', 'Glob', 'Grep']
const WEB_TOOLS = ['WebFetch', 'WebSearch']

const cut = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max - 1)}…` : text

const firstLine = (value: unknown) =>
  typeof value === 'string' ? (value.split('\n')[0] ?? '').trim() : ''

const tail = (path: string) => path.split(/[\\/]/).slice(-2).join('/')

/** Which place a tool call belongs to and the one line the log shows for it. */
export const classify = (
  tool: string,
  input: Record<string, unknown>,
): { place: Place; text: string } => {
  if (tool.startsWith('mcp__')) {
    const [, server = '', name = ''] = tool.split('__')

    return { place: 'mcp', text: cut(`${server}: ${name}`, 70) }
  }
  if (tool === 'Bash' || tool === 'PowerShell') {
    const command = firstLine(input.command)
    const isGit = /(^|[;&|]\s*)git\s/.test(command)

    return { place: isGit ? 'git' : 'shell', text: cut(command, 70) }
  }
  if (FILE_TOOLS.includes(tool)) {
    const target = firstLine(input.file_path ?? input.path ?? input.pattern)

    return { place: 'files', text: cut(`${tool} ${tail(target)}`.trim(), 70) }
  }
  if (WEB_TOOLS.includes(tool)) {
    return {
      place: 'web',
      text: cut(`${tool} ${firstLine(input.url ?? input.query)}`.trim(), 70),
    }
  }
  if (tool === 'Skill') {
    return { place: 'skills', text: cut(`Skill ${firstLine(input.skill)}`, 70) }
  }

  return {
    place: 'claude',
    text: cut(`${tool} ${firstLine(input.description)}`.trim(), 70),
  }
}

const esc = (text: string) =>
  text.replace(/[&<>"]/g, c =>
    c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : '&quot;',
  )

const n = (value: number) => Math.round(value * 10) / 10

const point = (radius: number, degrees: number) => {
  const angle = (degrees * Math.PI) / 180

  return { x: n(CX + radius * Math.cos(angle)), y: n(CY + radius * Math.sin(angle)) }
}

// Fixed seats between the stations' spokes: a new agent takes the next one
// and no agent already on the map ever moves.
const SEATS = [-60, 0, 60, 120, 180, 240, -75, -15, 45, 105, 165, 225]

/** Where agent number `no` sits on the outer ring, for as long as it lives. */
export const seat = (no: number) => {
  const degrees = SEATS[(no - 1) % SEATS.length] ?? 0

  return { ...point(OUTER, degrees), degrees }
}

const tokens = (scheme: 'light' | 'dark') =>
  Object.entries(STATIONS)
    .map(([key, s]) => `--s-${key}:${s[scheme]}`)
    .join(';')

const STYLE = `
:root{--bg:#fafafa;--card:#fff;--fg:#16181d;--muted:#6b717c;--faint:#a0a6b0;--line:rgba(0,0,0,.09);--idle:#c9ced6;--claude:#c8603f;--claude-fg:#a8482a;--done:#1d8a4e;--fail:#c23b2c;${tokens('light')}}
@media (prefers-color-scheme:dark){:root{--bg:#0f1114;--card:#121418;--fg:#e8eaed;--muted:#8b919c;--faint:#565c66;--line:rgba(255,255,255,.07);--idle:#353a43;--claude:#d97757;--claude-fg:#edbfa9;--done:#5dbb8a;--fail:#f0705f;${tokens('dark')}}}
text{dominant-baseline:central}
.lbl{font:500 9.5px ui-monospace,Consolas,monospace;letter-spacing:.08em;text-anchor:middle}
.num{font:500 11px ui-monospace,Consolas,monospace;fill:var(--fg);text-anchor:middle}
.name{font:500 11.5px ui-sans-serif,system-ui,sans-serif}
@media (prefers-reduced-motion:no-preference){
.fin{animation:fin ${FLOW_MS}ms linear infinite var(--flow)}
.fout{animation:fout ${FLOW_MS}ms linear infinite var(--flow)}
.pulse{animation:pulse ${PULSE_MS}ms ease-out infinite var(--pulse);transform-box:fill-box;transform-origin:center}
.in{animation:in ${ENTER_MS}ms cubic-bezier(.2,.8,.2,1) both;transform-box:fill-box;transform-origin:center}
.grow{animation:grow ${ENTER_MS}ms cubic-bezier(.2,.8,.2,1) both}
}
@keyframes fin{to{stroke-dashoffset:11}}
@keyframes fout{to{stroke-dashoffset:-11}}
@keyframes pulse{from{transform:scale(1);opacity:.7}to{transform:scale(1.6);opacity:0}}
@keyframes in{from{opacity:0;transform:scale(.5)}}
@keyframes grow{from{stroke-dashoffset:1}}
`

const color = (station: Station) => `var(--s-${station})`

const line = (from: { x: number; y: number }, to: { x: number; y: number }, rest: string) =>
  `<line x1="${from.x}" y1="${from.y}" x2="${to.x}" y2="${to.y}" stroke-linecap="round" ${rest}/>`

/**
 * The whole map as one SVG document: every line ends at Claude. Every moving
 * part runs on the clock (`now`), so a redraw carries on where it was instead
 * of starting over.
 */
export const drawMap = (scene: Scene): string => {
  const agents = scene.agents.slice(-MAX_ON_MAP)
  const busyAt = (station: Station) =>
    (scene.mainBusy && scene.mainAt === station) ||
    agents.some(agent => agent.isBusy && agent.at === station)
  const stations = Object.keys(STATIONS) as Station[]
  const working =
    agents.filter(agent => agent.status === 'run').length + (scene.mainBusy ? 1 : 0)
  const withNames = agents.length <= 6
  const fresh = (agent: MapAgent) => agent.age < ENTER_MS
  let out =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${MAP_W} ${MAP_H}" width="${MAP_W}" height="${MAP_H}" style="--flow:-${scene.now % FLOW_MS}ms;--pulse:-${scene.now % PULSE_MS}ms"><style>${STYLE}</style>` +
    `<defs><pattern id="dots" width="16" height="16" patternUnits="userSpaceOnUse"><circle cx="8" cy="8" r=".9" fill="var(--fg)" opacity=".07"/></pattern>` +
    `<radialGradient id="glow"><stop offset="0" style="stop-color:var(--claude);stop-opacity:.22"/><stop offset="1" style="stop-color:var(--claude);stop-opacity:0"/></radialGradient></defs>` +
    `<rect x=".5" y=".5" width="${MAP_W - 1}" height="${MAP_H - 1}" rx="12" fill="var(--bg)" stroke="var(--line)"/>` +
    `<rect x=".5" y=".5" width="${MAP_W - 1}" height="${MAP_H - 1}" rx="12" fill="url(#dots)"/>` +
    `<circle cx="${CX}" cy="${CY}" r="${INNER}" fill="none" stroke="var(--line)"/>` +
    `<circle cx="${CX}" cy="${CY}" r="${OUTER}" fill="none" stroke="var(--line)" stroke-dasharray="3 4"/>`
  if (working) out += `<circle cx="${CX}" cy="${CY}" r="80" fill="url(#glow)"/>`

  for (const key of stations) {
    const { deg } = STATIONS[key]
    const from = point(CLAUDE_R + 1, deg)
    const to = point(INNER - 6, deg)
    out += line(from, to, 'stroke="var(--line)"')
    if (busyAt(key))
      out += line(from, to, `stroke="${color(key)}" stroke-width="2" stroke-dasharray="5 6" class="fout"`)
  }

  for (const agent of agents) {
    const { degrees } = seat(agent.no)
    const from = point(CLAUDE_R + 1, degrees)
    const to = point(OUTER - NODE_R - 1, degrees)
    // A new agent's line grows out of Claude; the rest are drawn as they are.
    out += line(
      from,
      to,
      fresh(agent)
        ? `stroke="var(--line)" pathLength="1" stroke-dasharray="1 1" class="grow" style="animation-delay:-${agent.age}ms"`
        : 'stroke="var(--line)"',
    )
    if (agent.isBusy)
      out += line(from, to, `stroke="${agent.at ? color(agent.at) : 'var(--claude)'}" stroke-width="2" stroke-dasharray="5 6" class="fin"`)
  }

  for (const key of stations) {
    const { deg, label } = STATIONS[key]
    const dot = point(INNER, deg)
    const text = point(INNER + 24, deg)
    const busy = busyAt(key)
    if (busy) out += `<circle cx="${dot.x}" cy="${dot.y}" r="7.5" fill="${color(key)}" opacity=".18"/>`
    out += `<circle cx="${dot.x}" cy="${dot.y}" r="3.5" fill="${busy ? color(key) : 'var(--idle)'}"/>`
    out += `<text x="${text.x}" y="${text.y}" class="lbl" fill="${busy ? color(key) : 'var(--faint)'}">${label.toUpperCase()}</text>`
  }

  if (working)
    out += `<circle cx="${CX}" cy="${CY}" r="${CLAUDE_R}" fill="none" stroke="var(--claude)" stroke-opacity=".5" class="pulse"/>`
  out += `<circle cx="${CX}" cy="${CY}" r="${CLAUDE_R + 3}" fill="none" stroke="var(--claude)" stroke-opacity=".08" stroke-width="6"/>`
  out += `<circle cx="${CX}" cy="${CY}" r="${CLAUDE_R}" fill="var(--card)" stroke="var(--claude)" stroke-opacity=".55"/>`
  out += `<text x="${CX}" y="${CY}" class="name" text-anchor="middle" font-weight="600" fill="var(--claude-fg)">Claude</text>`

  for (const agent of agents) {
    const { x, y, degrees } = seat(agent.no)
    const isSelected = agent.id === scene.selected
    // Colour means work: a station's colour while it is used, quiet otherwise.
    const stroke = agent.isBusy
      ? agent.at
        ? color(agent.at)
        : 'var(--claude)'
      : agent.status === 'done'
        ? 'var(--done)'
        : agent.status === 'fail'
          ? 'var(--fail)'
          : 'var(--muted)'
    out += fresh(agent) ? `<g class="in" style="animation-delay:-${agent.age}ms">` : '<g>'
    if (agent.isBusy) out += `<circle cx="${x}" cy="${y}" r="${NODE_R + 4}" fill="${stroke}" opacity=".16"/>`
    out += `<circle cx="${x}" cy="${y}" r="${NODE_R}" fill="var(--card)" stroke="${stroke}" stroke-opacity="${agent.status === 'done' && !agent.isBusy ? 0.55 : 1}" stroke-width="${isSelected ? 2 : 1}"/>`
    out += `<text x="${x}" y="${y}" class="num">${agent.no}</text>`
    if (withNames || isSelected) {
      const right = Math.cos((degrees * Math.PI) / 180) > 0
      out += `<text x="${n(x + (right ? 23 : -23))}" y="${y}" class="name" text-anchor="${right ? 'start' : 'end'}" fill="${isSelected || agent.isBusy ? 'var(--fg)' : 'var(--muted)'}">${esc(cut(agent.label, 16))}</text>`
    }
    out += '</g>'
  }

  return `${out}</svg>`
}
