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

test('no agent sits straight behind a station', () => {
  for (let count = 1; count <= 12; count++)
    for (let index = 0; index < count; index++) {
      const { x, y } = seat(index, count)
      const degrees = (Math.atan2(y - 150, x - 200) * 180) / Math.PI + 90
      const within = ((degrees % 60) + 60) % 60
      expect(within > 14 && within < 46).toBe(true)
    }
})

test('the map lights the line in use and dots the MCP one', () => {
  const svg = drawMap({
    agents: [
      { id: 'a', no: 1, label: '<b>&', status: 'run', fill: 0.5, at: 'mcp', from: 'skills', isBusy: true },
    ],
    mainBusy: false,
  })

  expect(svg.includes('lit glow dash')).toBe(true)
  expect(svg.includes('class="hop"')).toBe(true)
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
