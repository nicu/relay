# Installed plugins and a status walk

Status: Built.

A team's own plugin, not shipped with Relay, walks an issue through its workflow's statuses (Construction's many steps) one move at a time. Relay gains what it needs to load and draw such a plugin; the plugin itself is an example in `examples/`.

## Decisions

- **Installing**: Settings › Plugins › **Open folder** shows Relay's plugins folder (`userData/plugins/`); the user copies a plugin's folder into it, by any name, and deletes it there to remove it. **Refresh** reads the folder again. Relay never copies, moves or deletes plugins. Off until turned on in Settings › Plugins.
- **No time limit**: a plugin command runs until it ends (a walk waits on Jira; assistant plugins will run long). Turning the plugin off, or Restart, stops it.
- **Slot `issue.status`**: a small button beside the status pill wherever a status shows (the issue's header and details, the peek), the same everywhere. Context `{ key, statusId, status }`. The manifest says on which statuses it shows (`when: { statuses: [...] }`), so Relay draws it without starting the plugin. While its command runs on that issue, it shows the in-progress icon.
- **A move that waits** (`issues.moveNow { key, statusId }`, effect `jira`): sends the move to Jira now, not through the outbox's next push, and answers the status Jira reached, or what the move asks (`asks`). Applied locally as any move; undoable from a window.
- **Time asked mid-walk**: the plugin's command returns the move's asks; from a window, Relay opens the Log work and move dialog for that step, and once it's made runs the plugin's command again, which walks on. From ⌘K the same; from MCP the asks are the answer.

## The example: `examples/status-walk/`

- `STEPS`: the statuses in order, hardcoded. From the issue's status, if it's one of them, move to the next; wait for Jira; repeat until the last.
- One command, _Move to In Construction_ (its last step): ⌘K, MCP, the status button. Read & write.
- `when.statuses`: every step but the last.

## Phases

On a branch, each tried before the next.

1. **The plugins folder** (built): Settings › Plugins › Open folder and Refresh, loading the plugins there, no time limit (docs/plugins.md › Installed plugins).
2. **The slot and the waiting move** (built, docs/plugins.md › Commands and slots): `issue.status` with `when` and the in-progress icon; `issues.moveNow`; `moveAsks` opening the Move dialog, whose `then` runs the command again.
3. **The example plugin** (built): `examples/status-walk/`, its walk reading the moves with `issues.transitions` and making each with `issues.moveNow`; tested in the plugin sandbox (`status-walk-example.test.ts`).
