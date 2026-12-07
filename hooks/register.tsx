import type { AgentInfo, EngineInterface, Register } from 'claude-code'

import { classify, drawMap, ENTER_MS, MAP_H, MAP_W, MAX_ON_MAP, STATIONS } from './scene'
import type { MapAgent, Place, Station } from './scene'

const PANE = 'agent-map'
const MAIN = 'main'
/** A call stays lit this long after it ends, so a 50 ms read is still seen on the map. */
const LINGER_MS = 4000
const LOG_ROWS = 12

type Row = {
  id: string
  /** The loop that made the call: an agent's id, or `main`. */
  loop: string
  place: Place
  text: string
  startedAt: number
  endedAt?: number
  isError: boolean
}

// shortcut: session values live in module variables, so a reload of the mod
// empties the log; move them to $.state atoms if the log must outlive one.
let rows: Row[] = []
const where = new Map<string, { at?: Station }>()
// The map is redrawn only when what it shows changes: an unchanged picture
// keeps running, while a new one would start its frame over.
let mapKey = ''
let mapSvg = ''
/** When the pane first saw each agent, so a late-noticed one still fades in. */
const seen = new Map<string, number>()
let selected: string | undefined
let isSplitting = false

const isStation = (place: Place): place is Station => place !== 'claude'

const isBusy = (loop: string, now: number) =>
  rows.some(
    row =>
      row.loop === loop &&
      isStation(row.place) &&
      (row.endedAt === undefined || now - row.endedAt < LINGER_MS),
  )

const STATUS: Record<AgentInfo['status'], MapAgent['status']> = {
  pending: 'wait',
  running: 'run',
  waiting: 'wait',
  idle: 'wait',
  completed: 'done',
  failed: 'fail',
  killed: 'fail',
}
const WORD = { run: 'working', wait: 'waiting', done: 'done', fail: 'failed' }
const TONE = {
  run: 'suggestion',
  wait: 'warning',
  done: 'success',
  fail: 'error',
} as const

const clock = (ms: number) => {
  const seconds = Math.max(0, Math.floor(ms / 1000))

  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
}

const took = (row: Row) =>
  row.endedAt === undefined
    ? '…'
    : row.endedAt - row.startedAt < 1000
      ? `${row.endedAt - row.startedAt} ms`
      : `${((row.endedAt - row.startedAt) / 1000).toFixed(1)} s`

const nameOf = (agent: AgentInfo) => agent.name ?? agent.description

const redraw = ($: EngineInterface) => void $.ui.invalidate('ui.render')

const startAgent = async ($: EngineInterface, text: string) => {
  const prompt = text.trim()
  if (!prompt) return
  const parent = isSplitting ? selected : undefined
  isSplitting = false
  const description = prompt.slice(0, 40)
  // A split is a fork: it starts from the chosen agent's own conversation.
  const started = await $.agent.spawn(
    parent
      ? { prompt, description, subagentType: 'fork', parentAgentId: parent }
      : { prompt, description },
  )
  if (started.deny) void $.ui.toast(`Agent not started: ${started.deny}`)
  else if (started.agentId) selected = started.agentId
  redraw($)
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'agent-map',
      description: 'Show the live map of this session’s agents',
    })
    void $.ui.open({ id: PANE, title: 'Agent Map' })
    // An agent's status, summary and tokens change with no event of ours.
    $.clock.every(3000, () => redraw($))

    return next(e)
  })

  on('command.run', { command: 'agent-map' }, async $ => {
    await $.ui.open({ id: PANE, title: 'Agent Map' })

    return { text: 'Agent Map opened.' }
  })

  on('tool.call', async ($, e, next) => {
    const loop = e.agentId ?? MAIN
    const { place, text } = classify(e.tool, e as Record<string, unknown>)
    const row: Row = {
      id: e.tool_use_id,
      loop,
      place,
      text,
      startedAt: Date.now(),
      isError: false,
    }
    rows = [...rows, row].slice(-200)
    if (isStation(place)) {
      where.set(loop, { at: place })
    }
    redraw($)
    try {
      const ran = await next(e)
      row.isError = ran.deny !== undefined || ran.isError === true

      return ran
    } catch (error) {
      row.isError = true
      throw error
    } finally {
      row.endedAt = Date.now()
      redraw($)
      $.clock.after(LINGER_MS + 100, () => redraw($))
    }
    // The map only watches: if its own bookkeeping fails, the call still runs.
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const elements = $.ui.resolve(e)
    const { Box, Text, Button } = elements
    const now = Date.now()
    // Unsized, the desktop draws the map tiny: fill the pane, about 8 px a column.
    const mapWidth = Math.min(720, Math.max(320, e.props.bodyColumns * 8))
    const agents = (await $.agent.list()).sort(
      (a, b) => a.startTime - b.startTime,
    )
    if (selected && !agents.some(agent => agent.id === selected)) {
      selected = undefined
      isSplitting = false
    }
    const chosen = agents.find(agent => agent.id === selected)
    const numbered = agents.map((agent, index) => ({ agent, no: index + 1 }))
    const working = agents.filter(agent => STATUS[agent.status] === 'run')
    const shown = rows
      .filter(row => !selected || row.loop === selected)
      .slice(-LOG_ROWS)
      .reverse()

    const whoOf = (loop: string) => {
      const by = agents.find(agent => agent.id === loop)

      return by ? nameOf(by) : 'Claude'
    }
    for (const agent of agents) if (!seen.has(agent.id)) seen.set(agent.id, now)
    const toMapAgent = ({ agent, no }: (typeof numbered)[number]): MapAgent => ({
      id: agent.id,
      no,
      label: nameOf(agent),
      status: STATUS[agent.status],
      age: now - (seen.get(agent.id) ?? now),
      at: where.get(agent.id)?.at,
      isBusy: isBusy(agent.id, now),
    })

    const scene = {
      // The newest agents take the ring; the list below has them all.
      agents: numbered.slice(-MAX_ON_MAP).map(toMapAgent),
      selected,
      mainAt: where.get(MAIN)?.at,
      mainBusy: isBusy(MAIN, now),
      now,
    }
    // A new agent counts as one change while it fades in, not as one per draw.
    const key = JSON.stringify(scene, (field, value) =>
      field === 'now' ? undefined : field === 'age' ? value < ENTER_MS : value,
    )
    if (key !== mapKey) {
      mapKey = key
      mapSvg = drawMap(scene)
    }

    return (
      <Box flexDirection="column" gap={1}>
        {'Svg' in elements && (
          <elements.Svg
            isInteractive
            width={mapWidth}
            height={Math.round((mapWidth * MAP_H) / MAP_W)}
            source={mapSvg}
            alt={`Map of ${agents.length} agents, ${working.length} working, each linked to Claude and to the station it uses.`}
          />
        )}

        <Box flexDirection="column">
          <Text weight="semibold">
            {agents.length} agents · {working.length} active
          </Text>
          {agents.length === 0 && (
            <Text dimColor>No agents yet. Type a task below to start one.</Text>
          )}
          {numbered.map(({ agent, no }) => {
            const status = STATUS[agent.status]

            return (
              <Button
                key={`agent-${agent.id}`}
                plain
                onPress={() => {
                  selected = agent.id
                  isSplitting = false
                  redraw($)
                }}
              >
                {agent.id === selected ? '▸ ' : '  '}
                {no} {nameOf(agent)}{' '}
                <Text color={TONE[status]}>{WORD[status]}</Text>{' '}
                <Text dimColor>
                  {(agent.label.split('\n')[0] ?? '').slice(0, 60)} ·{' '}
                  {clock(now - agent.startTime)}
                </Text>
              </Button>
            )
          })}
        </Box>

        {chosen && (
          <Box flexDirection="column">
            <Text weight="semibold">Selected · {nameOf(chosen)}</Text>
            <Text dimColor>
              {chosen.type} · {chosen.model ?? 'model unknown'} ·{' '}
              {Math.round(chosen.tokenCount / 1000)}k tokens
              {where.get(chosen.id)?.at
                ? ` · at ${STATIONS[where.get(chosen.id)?.at ?? 'files'].label}`
                : ''}
            </Text>
            <Text dimColor>{chosen.cwd}</Text>
            <Box flexDirection="row" gap={1}>
              <Button
                key="open"
                onPress={async () => {
                  const moved = await $.ui.view({ agentId: chosen.id })
                  if (moved.deny) void $.ui.toast(moved.deny)
                }}
              >
                Open chat
              </Button>
              <Button
                key="split"
                variant={isSplitting ? 'primary' : 'secondary'}
                onPress={() => {
                  isSplitting = !isSplitting
                  redraw($)
                }}
              >
                Split
              </Button>
              <Button
                key="all"
                onPress={() => {
                  selected = undefined
                  isSplitting = false
                  redraw($)
                }}
              >
                Show all
              </Button>
            </Box>
          </Box>
        )}

        {'Input' in elements && (
          <elements.Input
            key="task"
            label={
              isSplitting && chosen
                ? `Split off from ${nameOf(chosen)}`
                : 'New agent'
            }
            placeholder={
              isSplitting
                ? 'What should the split-off agent do?'
                : 'What should the new agent do?'
            }
            submitLabel="start agent"
            onSubmit={text => startAgent($, text)}
          />
        )}

        <Box flexDirection="column">
          <Text weight="semibold">
            Log · {chosen ? `only ${nameOf(chosen)}` : 'everything'}
          </Text>
          {shown.length === 0 && <Text dimColor>Nothing yet.</Text>}
          {shown.map(row => {
            const tone = row.isError
              ? 'error'
              : row.endedAt === undefined
                ? 'suggestion'
                : 'success'

            return (
              <Text mono>
                <Text color={tone}>
                  {row.isError ? '✕' : row.endedAt === undefined ? '●' : '·'}
                </Text>{' '}
                <Text dimColor>{whoOf(row.loop).slice(0, 14)}</Text>{' '}
                {isStation(row.place) ? `${STATIONS[row.place].label}: ` : ''}
                {row.text} <Text dimColor>{took(row)}</Text>
              </Text>
            )
          })}
        </Box>
      </Box>
    )
  })
}
