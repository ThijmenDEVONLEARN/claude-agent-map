import { expect, test } from 'claude-code/testing'

import { classify, drawMap, seat } from '../hooks/scene'

const PANE = {
  plugin: 'agent-map',
  component: 'Pane',
  requestId: 'agent-map',
  props: {
    title: 'Agent Map',
    isFocused: false,
    bodyColumns: 40,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 20 },
    view: {},
  },
} as const

test('a call is sorted to its station', () => {
  expect(classify('Bash', { command: 'git pull origin main' }).place).toBe('git')
  expect(classify('Bash', { command: 'cd app && git status' }).place).toBe('git')
  expect(classify('Bash', { command: 'ls legit' }).place).toBe('shell')
  expect(classify('mcp__github__get_me', {})).toEqual({
    place: 'mcp',
    text: 'github: get_me',
  })
  expect(classify('Read', { file_path: '/a/b/c/d.ts' }).text).toBe('Read c/d.ts')
  expect(classify('Agent', { description: 'x' }).place).toBe('claude')
})

test('no agent sits straight behind a station, and seats never move', () => {
  const seats = new Set<string>()
  for (let no = 1; no <= 12; no++) {
    const { x, y } = seat(no)
    const degrees = (Math.atan2(y - 150, x - 240) * 180) / Math.PI + 90
    const within = (((degrees % 60) + 60) % 60 + 0.5) % 60
    expect(within > 14 && within < 47).toBe(true)
    seats.add(`${x},${y}`)
  }
  expect(seats.size).toBe(12)
  expect(seat(3)).toEqual(seat(3))
})

test('the map lights the line in use and keeps its animations on the clock', () => {
  const scene = {
    agents: [
      { id: 'a', no: 1, label: '<b>&', status: 'run' as const, age: 100, at: 'mcp' as const, isBusy: true },
    ],
    mainBusy: false,
    now: 1_800_450,
  }
  const svg = drawMap(scene)

  expect(svg.includes('var(--s-mcp)" stroke-width="2" stroke-dasharray="5 6" class="fin"')).toBe(true)
  expect(svg.includes('--flow:-450ms')).toBe(true)
  expect(svg.includes('class="in" style="animation-delay:-100ms"')).toBe(true)
  expect(drawMap({ ...scene, agents: [{ ...scene.agents[0]!, age: 5000 }] }).includes('class="in"')).toBe(false)
  expect(svg.includes('&lt;b&gt;&amp;')).toBe(true)
  expect(svg.includes('<b>')).toBe(false)
})

test('the pane logs a call and starts an agent, on both surfaces', async ($, on) => {
  const spawned: unknown[] = []
  on('command.register', () => ({ value: { command: 'agent-map' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('tool.call', () => ({ result: {} }))
  on('agent.list', () => ({ value: [] }))
  on('agent.spawn', (_, e) => (spawned.push(e), { model: 'haiku', agentId: 'a1' }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.tool.call({ tool: 'Bash', command: 'git pull' })

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })

    expect(await ui.find({ type: 'Text', text: /Git: git pull/ })).toBeDefined()
    await ui.input({ key: 'task', text: 'Read the README' })
    await ui.unmount()
  }
  expect(spawned.length).toBe(2)
})
