# Agent Map

A mod for Claude Code that draws a live, animated map of every agent in your session, beside the chat. You see which agents exist, what each one is doing right now, and you can open, add or split an agent from the same pane.

![The map with four agents](docs/map.png)

## What it shows

- **The map.** Claude sits in the middle. The inner ring holds six stations, each with its own colour: Files, Shell, Git, Web, MCP and Skills. The outer ring holds your agents. Every line ends at Claude.
- **Colour means work.** What is idle stays grey. While an agent works, its node and its line take the colour of the station it uses, and dashes run along the line to Claude and on to that station.
- **Nothing jumps.** Every agent keeps its own seat on the ring. A new agent fades in on a free seat and its line grows out of Claude; the others stay where they are.
- **Smooth while it updates.** The map is only redrawn when what it shows changes, and its animations run on the clock, so a redraw carries on where it was instead of starting over.
- **Agent list.** Every agent with its status (working, waiting, done, failed), what it is doing and for how long. Click one to select it.
- **Details.** Type, model, tokens and folder of the selected agent, with **Open chat** to jump to its transcript and **Split** to fork it.
- **New agent.** Type a task and press Enter to start another agent.
- **Log.** The last calls, newest first: who, where, what and how long. With an agent selected it shows only that agent.

## Install

At the prompt of a terminal session:

```
/plugin install agent-map --marketplace ThijmenDEVONLEARN/claude-agent-map
```

From a shell:

```
claude plugin install agent-map --marketplace ThijmenDEVONLEARN/claude-agent-map
```

In the desktop app, where `/plugin` does not run: click + next to the prompt box, then Plugins, Add marketplace with `ThijmenDEVONLEARN/claude-agent-map`, then Add plugin.

The pane opens when a session starts. `/agent-map` opens it again.

## Limits

- The animated map needs a surface that draws SVG: the desktop app's Code tab or VS Code. A terminal shows the agent list, the buttons and the log without the map.
- The map itself is not clickable. Agents are selected in the list under it.
- The map follows your system's light or dark setting, not the app's theme.
- The ring seats the 12 newest agents. Older ones stay in the list. With more than six on the ring, only the numbers are shown there; the names are in the list.
- Starting or splitting an agent runs a real agent and uses tokens. Watching costs nothing.
- The log shows the first line of each shell command and the file names of file calls. It is kept in memory for the session only and is never written to disk or sent anywhere.

## Develop

```
claude --plugin-dir .      # run it from this folder
claude plugin validate .   # check the manifest and hooks
claude plugin test .       # run tests/
```

`hooks/scene.ts` holds the pure parts (sorting a call to a station, drawing the SVG). `hooks/register.tsx` holds the hooks and the pane.

## License

MIT
