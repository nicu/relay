# Settings overhaul (proposal, Nov 23, 2026)

Status: Building. Agreed layout (Nov 23), built in docs/plans/overhaul.md's Settings phase. Built from `SETTINGS_NAV` and `SETTINGS` in `src/shared/settings.ts`: 4 groups, 15 sections, ~75 rows before it. Companion to [consistency-audit.md](consistency-audit.md).

## What's wrong today

### 1. Four permission systems for one question: "what may touch my data?"

| Who             | Where                           | Levels                                                  | Ask first                                        | Jira search                                              |
| --------------- | ------------------------------- | ------------------------------------------------------- | ------------------------------------------------ | -------------------------------------------------------- |
| Assistant       | Assistant › Changes             | Read / Read & write                                     | "Ask before changes" (`assistantAskBeforeWrite`) | follows MCP's `mcpAllowJql`, but ignores MCP's tool list |
| MCP server      | MCP & integrations › MCP server | Off / Read / Read & write                               | "Ask before write tools" (`mcpAskBeforeWrite`)   | "Allow Jira searches"                                    |
| Each MCP client | MCP & integrations › Clients    | Read only / Read & write (capped by the server's level) | —                                                | —                                                        |
| MCP tools       | MCP & integrations › Tools      | a tick per tool; "Relay’s Assistant keeps all of them"  | —                                                | —                                                        |
| Each plugin     | Plugins                         | Off / Read / Read & write                               | none at all                                      | —                                                        |

- Three of these systems have their own level control. Two have an "ask first" toggle; plugins have none.
- An MCP client is limited by two levels at once. In the screenshot the server is set to Read and the client to "Read only", so neither control alone says what the client can do.
- Both "ask" descriptions still say changes "wait in Inbox"; reviews now have their own dialog.

### 2. One topic split across sections

- **Your working time** is spread over four places:
  - General › Region: week start, time format, working hours, break, working days
  - General › Days off: days off, calendar feed
  - Timesheet: worklog steps, drafts
  - Notifications: quiet hours, digest
- **Retention and storage**: Jira › Sync › "Keep history for" sits apart from Data › attachment cache, size limit and usage (three rows for one cache).
- **Keyboard**: the global shortcut "Search from anywhere" is in General; every other shortcut is in Keyboard.
- **Window frame**: Appearance has the custom-frame rows (4 conditional sub-rows); "Window frame on Linux" is under Advanced. Advanced holds only that row and "Tabs kept ready".
- **Git**:
  - Repositories sits under _Jira_.
  - It holds two playbook triggers ("On a new branch", "On a merge"), which belong to Playbooks.
  - "Use code from repositories" sits in Assistant.
- **AI apps**: "Open in" (default app, Claude Code opens in) sits under MCP, but it's the Assistant's hand-off, not the server.
- **Nav groups**: MCP and Plugins are filed under the _Assistant_ group, but neither is the Assistant.

### 3. Duplicates

- **Version** twice: General › Updates › Version, and About › Version.
- **Rules page entries** in settings: Notifications › "Notification rules" is only a link to the Rules page. Workflow & rules › Rules import/export repeats the Rules page's own menu.
- **Errors**: About › Errors links to the Errors page.
- **Last sync**: Jira › "Last sync" repeats the status bar's sync mark.
- **Status rows**: Model › Status and MCP › Status are two separate status rows, each drawn differently.

### 4. Rows that aren't settings, or don't apply

- **Coming-soon rows**: "Show in menu bar" and "Send crash reports" are `available: false`.
- **Model page, other providers' rows**: shows "Keep Built-in loaded" and "About 5 GB while loaded" when the provider is OpenAI-compatible (screenshot).
- **API key on a local endpoint**: the row shows "Stored in the keychain / Remove" although its own text says local servers need none.
- **Answer times**: a histogram of the last 7 answers, under "Speed". It's diagnostics, not a choice.
- **Testing instructions field and template**: these configure one rule condition, and belong in that condition's editor.
- **Quick actions**: the section says "everything here can be changed per chat"; it's composer setup, so it belongs in the composer or on the Assistant page.
- **Signal weights**: 7 multiplier rows (×0.25–×3) tune the draft algorithm. Hardly anyone will change them, and nothing shows what a change does.
- **Open to**: offers Rules but not Activity or Releases.

### 5. Wording

- "Right panel" (Appearance) vs "side panel" elsewhere.
- "Colour" here vs American spelling elsewhere.
- The MCP client row shows the label "Claude Desktop" over the reported name "Claude-code 2.1.330".

## Proposed layout

15 sections → 10, ~75 rows → ~42. **Drop** = gone (the default stays), **Move** = leaves Settings for the page it configures, **Merge** = folded into another row.

### App

**General**

- Open at login · Open to (any sidebar page) · Dock badge
- Updates: auto-update and **one** Version row (with Get update)

**Appearance**

- Theme · Colour · Contrast · Backgrounds · Font size · Show projects and epics in the sidebar
- Custom window frame: one row that expands to its four sub-settings, and on Linux also offers "system frame" (absorbs Advanced › Window frame)
- Side panel tone (renamed)
- Clay

**Keyboard**

- Search from anywhere (moved from General) · Shortcuts

**Notifications**

- Notify for · Sound · Quiet hours · Morning digest

### Work

**Schedule** (new single entry for your working time)

- Week starts on · Time format
- Working days · Working hours · Break
- Days off · Calendar feed (with its status inline, not a separate row)

**Timesheet**

- Worklog steps · Auto-fit drafts · Never draft time for · Ignore changes to
- Signal weights: dropped (defaults stay in code)

### Connections

**Jira**

- Account · Sync every · Sync when the computer wakes

**Repositories** (moved out of the Jira group)

- Linked repositories · Your commit emails · Branch name
- Assistant reads their code: merged from Assistant › "Use code from repositories", stated once here

**AI model**

- Provider, then **only that provider's rows**:
  - Claude / OpenAI: API key, model
  - OpenAI-compatible: endpoint, model, API key only for a non-local endpoint
  - Built-in: keep loaded
- One status line, with Test, beside the provider
- What leaves this computer

**Access** (new single entry, replaces Assistant › Changes, MCP server, Clients and Plugins)

- **Local MCP server**: On / Off, port. The server level goes; each client carries its own.
- **One list of everything that can act on your data**, one row each, with the same Off / Read / Read & write control:
  - Relay’s Assistant
  - each MCP client (Copy config, Regenerate, Remove in its row menu, not four buttons)
  - each plugin
  - Add client
- **Ask before changes**: one toggle for all of them, opening the review dialog ("wait for your OK", no Inbox).
- **Allow Jira searches**: one toggle for all of them, the Assistant included.
- **Tools**: collapsed under "Choose tools…", and applies to the Assistant too (closes the `mcpDisabledTools` gap).
- **Open in**: default app, Claude Code opens in.

### Data

**Data & privacy**

- Local database (Show) · Keep history for (moved from Jira)
- Attachment cache: one row with on/off, limit and current size together
- Clear data… · Reset all settings · Sign out and remove all data

**About**

- Release notes · Logs · Report an issue · Licenses
- Version is in General, Errors is on its own page

### Leaves Settings

| Row                                   | Goes to                                                  |
| ------------------------------------- | -------------------------------------------------------- |
| Notification rules (link)             | dropped: Rules page is in the sidebar and ⌘K             |
| Rules import / export                 | Rules page menu (already there)                          |
| Run rules after sync                  | Rules page menu                                          |
| Testing instructions field + template | the Testing instructions condition's editor              |
| On a new branch / On a merge          | each playbook's trigger on the Playbooks page            |
| Quick actions                         | the composer's quick-action menu ("Edit quick actions…") |
| Answer times                          | dropped entirely                                         |
| Tabs kept ready                       | dropped; fixed at 1 (only the shown tab)                 |
| Last sync                             | dropped; status bar                                      |
| Errors (About)                        | dropped; Errors page                                     |
| Show in menu bar, Send crash reports  | dropped until they exist                                 |

## Decisions (all made Nov 23)

1. ~~**Access model**~~ **Decided (Nov 23):** one Access list. The Assistant, each MCP client and each plugin get the same Off / Read / Read & write control. The server level goes; the server is On/Off plus port. One "Ask before changes" and one "Allow Jira searches" apply to all of them.
2. **Decided:** signal weights are dropped from Settings; today's defaults stay in code.
3. **Decided:** "Tabs kept ready" is dropped and fixed at 1 (only the shown tab stays loaded); the Advanced section goes.
4. **Decided:** "Answer times" is dropped entirely.
5. **Decided:** nav groups App / Work / Connections / Data.
