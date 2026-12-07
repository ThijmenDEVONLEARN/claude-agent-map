// Pure drawing and classifying: no engine calls, so it tests without a session.

export const STATIONS = {
  files: { x: 200, y: 78, label: 'Files', light: '#2f6fe0', dark: '#6aa5ff' },
  shell: { x: 262, y: 114, label: 'Shell', light: '#d9640f', dark: '#ff9a4d' },
  git: { x: 262, y: 186, label: 'Git', light: '#7a4fd0', dark: '#b197fc' },
  web: { x: 200, y: 222, label: 'Web', light: '#d42a7b', dark: '#ff6fb1' },
  mcp: { x: 138, y: 186, label: 'MCP', light: '#a77b06', dark: '#f2c744' },
  skills: { x: 138, y: 114, label: 'Skills', light: '#5b8f0c', dark: '#a8dc4a' },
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
  /** 0 to 1: how full its context window is. */
  fill: number
  /** The station it uses now, lit while `isBusy`. */
  at?: Station
  /** The station it used just before, for the hop arrow. */
  from?: Station
  isBusy: boolean
}

export type Scene = {
  agents: MapAgent[]
  selected?: string
  /** The main conversation's own station, lit while `mainBusy`. */
  mainAt?: Station
  mainFrom?: Station
  mainBusy: boolean
}

const CX = 200
const CY = 150
const RING = 118
/**
 * The part of the drawing in use: with no agents only the stations, so the
 * map fills its box instead of leaving the empty agent ring around it.
 */
export const viewOf = (agentCount: number) =>
  agentCount === 0
    ? { x: 104, y: 54, width: 192, height: 192 }
    : { x: 40, y: 0, width: 320, height: 300 }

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

/** An agent's seat on the outer ring, never straight behind a station. */
export const seat = (index: number, count: number) => {
  let degrees = 30 + (index * 360) / count
  const within = ((degrees % 60) + 60) % 60
  if (within < 15) degrees += 15 - within
  else if (within > 45) degrees -= within - 45
  const angle = ((degrees - 90) * Math.PI) / 180

  return { x: n(CX + RING * Math.cos(angle)), y: n(CY + RING * Math.sin(angle)) }
}

const STYLE = `
:root{--card:#fff;--fg:#131820;--muted:#5d6675;--line:#d8dde5;--accent:#0e8494;--run:#0e8494;--wait:#b0750f;--done:#1d8a4e;--fail:#c23b2c;${Object.entries(
  STATIONS,
)
  .map(([key, s]) => `--s-${key}:${s.light}`)
  .join(';')}}
@media (prefers-color-scheme:dark){:root{--card:#141920;--fg:#e4e9f0;--muted:#8792a3;--line:#2a323e;--accent:#41c6d6;--run:#41c6d6;--wait:#e2b04c;--done:#4cc38a;--fail:#f0705f;${Object.entries(
  STATIONS,
)
  .map(([key, s]) => `--s-${key}:${s.dark}`)
  .join(';')}}}
.lbl{font:600 10px ui-monospace,Consolas,monospace;fill:var(--fg);text-anchor:middle}
.m{fill:var(--muted);font-weight:400}
.lit{filter:drop-shadow(0 0 5px var(--c))}
.hop{transform:translateX(calc(var(--d)/2))}
@media (prefers-reduced-motion:no-preference){
.fly{animation:fly 1.3s ease-in-out infinite alternate}
.halo{animation:halo 1.8s ease-out infinite;transform-box:fill-box;transform-origin:center}
.dash{animation:dash 1s linear infinite}
.glow{animation:glow 1.4s ease-in-out infinite alternate}
.orbit{animation:spin 6s linear infinite;transform-origin:${CX}px ${CY}px}
.hop{animation:hop 1.5s ease-in-out infinite}
}
@keyframes fly{to{transform:translate(var(--dx),var(--dy))}}
@keyframes halo{from{transform:scale(1);opacity:.7}to{transform:scale(2.1);opacity:0}}
@keyframes dash{to{stroke-dashoffset:-12}}
@keyframes glow{from{opacity:.55}to{opacity:1}}
@keyframes spin{to{transform:rotate(360deg)}}
@keyframes hop{0%{transform:translateX(0);opacity:0}20%,75%{opacity:1}100%{transform:translateX(var(--d));opacity:0}}
`

const color = (station: Station) => `var(--s-${station})`

// A short arrow that flies from the station just left to the one in use.
const hop = (from: Station | undefined, to: Station | undefined) => {
  if (!from || !to || from === to) return ''
  const a = STATIONS[from]
  const b = STATIONS[to]
  const length = Math.hypot(b.x - a.x, b.y - a.y)
  const degrees = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI

  return (
    `<g transform="translate(${a.x} ${a.y}) rotate(${n(degrees)})">` +
    `<line x1="20" y1="0" x2="${n(length - 20)}" y2="0" stroke="${color(to)}" stroke-width="1" stroke-dasharray="1 4" opacity=".6"/>` +
    `<g transform="translate(20 0)"><path d="M0-4.5 9 0 0 4.5 2.5 0Z" fill="${color(to)}" class="hop" style="--d:${n(length - 49)}px"/></g></g>`
  )
}

/** The whole map as one SVG document: every line ends at Claude. */
export const drawMap = (scene: Scene): string => {
  const agents = scene.agents.slice(0, MAX_ON_MAP)
  const busyAt = (station: Station) =>
    (scene.mainBusy && scene.mainAt === station) ||
    agents.some(agent => agent.isBusy && agent.at === station)
  const stations = Object.keys(STATIONS) as Station[]
  const view = viewOf(agents.length)
  let out = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${view.x} ${view.y} ${view.width} ${view.height}" width="${view.width}" height="${view.height}"><style>${STYLE}</style>`

  for (const key of stations) {
    const { x, y } = STATIONS[key]
    const busy = busyAt(key)
    // MCP is always the dotted line; in use it moves and glows.
    const dots = key === 'mcp' ? ' stroke-dasharray="2 4"' : ''
    const cls = busy ? ` class="lit glow${key === 'mcp' ? ' dash' : ''}"` : ''
    out += `<line x1="${CX}" y1="${CY}" x2="${x}" y2="${y}" style="--c:${color(key)}" stroke="var(--c)" stroke-opacity="${busy ? 1 : 0.6}" stroke-width="${busy ? 3.5 : 1.5}" stroke-linecap="round"${dots}${cls}/>`
    if (busy)
      out += `<circle cx="${CX}" cy="${CY}" r="4.5" fill="${color(key)}" class="fly" style="--dx:${x - CX}px;--dy:${y - CY}px"/>`
  }

  agents.forEach((agent, index) => {
    const { x, y } = seat(index, agents.length)
    const isSelected = agent.id === scene.selected
    // A working agent's line takes the colour of the station it uses now.
    const stroke = agent.isBusy
      ? agent.at
        ? color(agent.at)
        : 'var(--run)'
      : isSelected
        ? `var(--${agent.status})`
        : 'var(--line)'
    const dots =
      agent.isBusy && agent.at === 'mcp' ? ' stroke-dasharray="2 4"' : ''
    const cls = agent.isBusy
      ? ` class="lit glow${agent.at === 'mcp' ? ' dash' : ''}"`
      : ''
    out += `<line x1="${x}" y1="${y}" x2="${CX}" y2="${CY}" style="--c:${stroke}" stroke="var(--c)" stroke-width="${agent.isBusy ? 3.5 : isSelected ? 2 : 1.5}" stroke-linecap="round"${dots}${cls}/>`
    if (agent.isBusy) {
      out += `<circle cx="${x}" cy="${y}" r="4.5" fill="${stroke}" class="fly" style="--dx:${n(CX - x)}px;--dy:${n(CY - y)}px"/>`
      out += hop(agent.from, agent.at)
    }
  })
  if (scene.mainBusy) out += hop(scene.mainFrom, scene.mainAt)

  for (const key of stations) {
    const { x, y, label } = STATIONS[key]
    const busy = busyAt(key)
    out += `<circle cx="${x}" cy="${y}" r="18" fill="var(--card)" style="--c:${color(key)}" stroke="var(--c)" stroke-opacity="${busy ? 1 : 0.85}" stroke-width="${busy ? 2.5 : 1.5}"${busy ? ' class="lit"' : ''}/>`
    out += `<text x="${x}" y="${y + 3}" class="lbl" style="font-size:9px;fill:${color(key)}">${label}</text>`
  }

  const working = scene.agents.filter(agent => agent.status === 'run').length
  out += `<circle cx="${CX}" cy="${CY}" r="34" fill="none" stroke="var(--accent)" stroke-width="1" stroke-dasharray="3 9" class="orbit" opacity=".6"/>`
  out += `<circle cx="${CX}" cy="${CY}" r="28" fill="var(--card)" stroke="var(--accent)" stroke-width="2.5"/>`
  out += `<text x="${CX}" y="${CY - 1}" class="lbl">CLAUDE</text><text x="${CX}" y="${CY + 11}" class="lbl m" style="font-size:8px">${working} working</text>`

  agents.forEach((agent, index) => {
    const { x, y } = seat(index, agents.length)
    const stroke = `var(--${agent.status})`
    const around = 2 * Math.PI * 16.5
    const fill = Math.min(1, Math.max(0, agent.fill))
    if (agent.status === 'run')
      out += `<circle cx="${x}" cy="${y}" r="13" fill="none" stroke="${stroke}" stroke-width="1.5" class="halo"/>`
    out += `<circle cx="${x}" cy="${y}" r="16.5" fill="none" stroke="${stroke}" stroke-width="2" opacity=".45" stroke-dasharray="${n(around * fill)} ${n(around)}" transform="rotate(-90 ${x} ${y})"/>`
    out += `<circle cx="${x}" cy="${y}" r="13" fill="var(--card)" stroke="${stroke}" stroke-width="${agent.id === scene.selected ? 3.5 : 2}"/>`
    out += `<text x="${x}" y="${y + 3.5}" class="lbl">${agent.no}</text>`
    out += `<text x="${x}" y="${y + (y < CY ? -22 : 31)}" class="lbl${agent.id === scene.selected ? '' : ' m'}">${esc(cut(agent.label, 12))}</text>`
  })

  return `${out}</svg>`
}
