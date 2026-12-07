# Open in…: outside AI apps

Any Assistant subject (an issue, an epic, a project or other scope, a rule, or nothing for a general chat) can start a conversation in an outside AI app instead of Relay's own Assistant. A short prompt and the subject's repository go into a link; the app opens with the prompt written and **never sent**: the user reads it and sends it there. It works without a model set up: none of it is behind `needsAssistant`.

## Targets

`src/shared/agents.ts` holds each app's link and how much prompt it takes. Links were checked against the apps' docs in 2026-10. **One list of outside apps** (`OUTSIDE_APPS`): each app once, with what Open in… starts in it (`opens`) and its MCP client kind (`mcp`); the targets (`AGENT_TARGETS`) and Settings › Access's client kinds (`MCP_CLIENT_KINDS`) are views of it, so an app has one name in both (Claude Desktop). Cursor and Other are MCP clients only; ChatGPT on the web opens only.

| Target                                                                         | Link                                                | Folder                                      | Prompt at most |
| ------------------------------------------------------------------------------ | --------------------------------------------------- | ------------------------------------------- | -------------- |
| Claude Code (Claude Desktop's Code tab, the default)                           | `claude://code/new?q=…&folder=…`                    | the repository (Desktop asks to confirm it) | 14,000         |
| Claude Code (a terminal: Settings › AI model › Open in › Claude Code opens in) | `claude-cli://open?q=…&cwd=…`                       | the repository                              | 5,000          |
| Claude Desktop (a Claude Desktop chat)                                         | `claude://claude.ai/new?q=…`                        | none                                        | 14,000         |
| Codex / ChatGPT (the ChatGPT desktop app's Codex, or the Codex app)            | `codex://new?prompt=…&path=…`                       | the repository                              | 12,000         |
| ChatGPT (web)                                                                  | `https://chatgpt.com/?q=…` (undocumented by OpenAI) | none                                        | 6,000          |

**Claude Code opens in Relay** (a prototype, `claudeCodeIn: 'relay'`): no app and no link. `agents.open` starts or continues the chat with `via: 'claude'` (`assistant.startChat`, `assistant.send`, `assistant.runSkill`), and that turn is answered by the `claude` command run headless, whatever the model provider is (`answerWithCli`, `cliForTurn` in `src/main/assistant/turn-models.ts`; docs/assistant.md › Setup says how it runs). It answers `{ status: 'asked' }` and the window shows the chat (`useOpenInAgent`); the answer is an ordinary one, so no external turn is noted. An issue opened as it is asks where it stands. Regenerate uses the provider's model, not the CLI.

The terminal link works once Claude Code has run interactively on that computer (it registers the handler then).

## Main: `agents.open`

`src/main/features/agents.ts` (`registerAgents`) handles `agents.open { target, tags?, scope?, skillId?, text?, repoId?, conversationId? }` (`tags`: the chat's, or the issue's key from its menu):

- **A short prompt, always.** The app reads Jira itself with Relay's MCP tools, so the prompt only says what to do and about what. Open in… says first when the app can't (`readsRelayNote`: the server off, no client of the app's kind on this account or that client off; ChatGPT on the web never): an issue's Open in ▸ submenu leads with the note and Set up in Settings › Access…, and Ask's ⌄ marks the app `Can’t read Relay`. It still opens.
- **The subject, in a line.** The tags: `Work on APP-9: its title.` (`About …` after an ask; several, each with its title, `;` between). One tag is the issue a skill's answer goes to. A scope: what it is and how to find it (`scopeText`, which names the tools). A rule: its name and id, to read with `get_rule`. Nothing: only the ask.
- **The ask.** A skill's prompt, ending with where the answer goes in words the user acts on ("Write it as a comment on ONE-12, ready to paste"), then the user's words.
- **The last line** tells the app to use Relay's MCP tools, by name (`USE_TOOLS`): `get_issue`, `get_issue_comments` for an ask about the latest comments, the searches.
- **The cap.** Each target's limit is a hard cap, for a long ask or skill: anything over is cut.
- **The folder**, for targets that open one: the `repoId` given, else the project's last pick (the project the tags share, else the scope's; `projectRepos`, `*` for neither), else the only linked repository. With several and no pick the command answers `needsRepo` with them; the window asks (`useOpenInAgent`) and runs it again, and the pick becomes the project's.
- **Opening.** `claude:`, `claude-cli:` and `codex:` links open only from here: `checkLink(url, { schemes: AGENT_SCHEMES })`, then `outbound.open` (`context.outbound`) ([security.md](security.md)); `app.openExternal`'s own check stays https, http and mailto. https links (ChatGPT) go through `app.openExternal`. Nothing is spawned: the prompt and folder are percent-encoded into the link, so no text reaches a command line. When the system has no app for the link (`outbound.appFor`), the prompt is copied and a toast says the app isn't installed. In demo mode every app is there, and the link is recorded instead of opened.

## The external turn in the chat

Every handoff leaves an external turn where it came from, whichever way it started: `agents.open` runs `agents.logHandoff`, which adds a `system` message with a `handoff` (`AgentHandoff` in `shared/conversations.ts`, column `handoff`). It records what went (the app, the repository, a short ask, the prompt, and the params) and whether it `opened` or was `copied`; never what became of it, since Relay can't see the other app. Like every `system` message it is never replayed to the model.

- **Which chat:** the one it left from, else a new chat with the subject's tags and scope, so a handoff from an issue menu is found by the issue (`mentions`). A chat started this way shows in History like any other.
- **The turn** (`ConversationHandoffContainer`, `ChatBubble`'s `external`): what was asked in an outlined bubble, since no answer follows here, under the app and repository (`Claude Code · relay ↗`, or `Prompt copied for Claude Code`), then `time · Open again · Copy prompt · Show prompt`. Open again runs the same params in the same chat and adds another.
- **History** (`ConversationSummary.handoff`): when the last thing in a chat went outside, its row on the Assistant page says `Claude Code: Release notes` with a `↗`; the side panel's History shows the `↗`.
- `agents.*` isn't behind `needsAssistant`, so a handoff is kept without a model; it shows once the Assistant does.

## Where it shows

- **Issue menus**, every surface: Open in ▸ after Ask the Assistant ▸ (it shows without a model too). Each app opens a submenu: the issue as it is, then the issue quick actions and More skills (`issueAgentEntries`).
- **Commands**: `issues.openInAgent { key, target?, skillId? }` (without `target`, the default app, preference `agentDefault`; ⇧⌘J), with a ⌘K row per app for the selected issue (`agentRows`, `palette:issues.openInAgent#claude-code`, …). The window handles them (`useAgentCommands`, mounted in `WindowFrameContainer`).
- **⌘K, a chat shown**: Open This Chat in Claude Code, and each other app (`assistant.openChatInAgent`, one command with an entry per app; handled by the composer, which knows the chat's subject). It sends the subject alone, not what's written in the box.
- **Headers**: none of their own. The issue header's Ask (`IssueHeaderPresenter`, ⌘J) opens Relay's chat on the issue; Open in ▸ is the key's and the row's menus' (`useIssueLinks`).
- **The composer**, in every Assistant chat: Ask has a ⌄ to send to Relay's Assistant or an outside app (preference `composerSendTo`); Ask then reads "Ask Claude Code". What's written goes with the chat's subject (its issue or scope, a rule's, or a new chat's # pick), and the chat gets the external turn above, with no answer after it. Skills follow the same pick: the chat's `/` menu, its ⌘K skills and its starter cards open there too (`useChatSkills`; the menu's heading names the app), and so do a rule chat's starter questions. Ask the Assistant ▸ on an issue menu stays Relay's own.

## Settings

Settings › AI model › Open in: **Default app** (`agentDefault`, Claude Code first) and **Claude Code opens in** (`claudeCodeIn`: Claude Desktop or Terminal).
