# Settings rows

Every row of the Settings window (docs/settings.md), section by section, as `SETTINGS_NAV` orders them. Made from the definitions by `npm run docs:reference`; never edited by hand (`npm run lint` fails when it's stale).

## App

### General (`general`)

| row | label | control | preference | shown when |
| --- | --- | --- | --- | --- |
| `general.openAtLogin` | Startup › Open at login | toggle | `openAtLogin` |  |
| `general.openTo` | Startup › Open to | select | `openTo` |  |
| `general.dockBadge` | Startup › Dock badge | select | `dockBadge` |  |
| `general.autoUpdate` | Updates › Check for updates automatically | toggle | `autoUpdate` |  |
| `general.version` | Updates › Version | update |  |  |

### Appearance (`appearance`)

| row | label | control | preference | shown when |
| --- | --- | --- | --- | --- |
| `appearance.theme` | Theme › Theme | themes |  |  |
| `appearance.seed` | Theme › Colour | seed |  |  |
| `appearance.darkBackground` | Theme › Dark background | background |  |  |
| `appearance.lightBackground` | Theme › Light background | background |  |  |
| `appearance.contrast` | Theme › Contrast | slider | `contrast` |  |
| `appearance.panelTone` | Theme › Side panel tone | segmented | `panelTone` |  |
| `appearance.clay` | Theme › Clay | toggle | `clay` |  |
| `appearance.customFrame` | Window frame › Custom window frame | toggle | `customFrame` |  |
| `appearance.frameBackground` | Window frame › Frame background | frame |  | `"customFrame"` |
| `appearance.frameAccent` | Window frame › Frame accent | seed | `frameAccent` | `"customFrame"` |
| `appearance.frameContrast` | Window frame › Frame contrast | slider | `frameContrast` | `"customFrame"` |
| `appearance.frameOpacity` | Window frame › Frame opacity | slider | `frameOpacity` | `"glass"` |
| `appearance.glassPage` | Window frame › Glass page | toggle | `glassPage` | `"glass"` |
| `appearance.windowFrame` | Window frame › Title bar | select | `windowFrame` | `"linux"` |
| `appearance.fontSize` | Interface › Font size | segmented | `fontSize` |  |
| `appearance.sidebarEpics` | Interface › Show projects and epics in the sidebar | toggle | `sidebarEpics` |  |

### Keyboard (`keyboard`)

| row | label | control | preference | shown when |
| --- | --- | --- | --- | --- |
| `keyboard.spotlightShortcut` | Anywhere › Search from anywhere | segmented | `spotlightShortcut` |  |
| `keyboard.shortcuts` | In Relay › Shortcuts | shortcuts |  |  |

### Notifications (`notifications`)

| row | label | control | preference | shown when |
| --- | --- | --- | --- | --- |
| `notifications.notifyFor` | Desktop › Notify for | select | `notifyFor` |  |
| `notifications.sound` | Desktop › Sound | select | `sound` |  |
| `notifications.quietHours` | Desktop › Quiet hours | quiet-hours | `quietHours` |  |
| `notifications.digest` | Desktop › Morning digest | schedule | `digest` |  |

## Work

### Schedule (`schedule`)

| row | label | control | preference | shown when |
| --- | --- | --- | --- | --- |
| `schedule.weekStartsOn` | Week › Week starts on | select | `weekStartsOn` |  |
| `schedule.timeFormat` | Week › Time format | segmented | `timeFormat` |  |
| `schedule.workingDays` | Working time › Working days | weekdays | `workingDays` |  |
| `schedule.workingHours` | Working time › Working hours | time-range | `workingHours` |  |
| `schedule.breakMinutes` | Working time › Break | select | `breakMinutes` |  |
| `schedule.daysOff` | Days off › Days off | days-off | `daysOff` |  |
| `schedule.calendarFeed` | Days off › Calendar feed | calendar-feed |  |  |

### Timesheet (`timesheet`)

| row | label | control | preference | shown when |
| --- | --- | --- | --- | --- |
| `timesheet.worklogStepMinutes` | Drafts › Worklog steps | select | `worklogStepMinutes` |  |
| `timesheet.autoFitDrafts` | Drafts › Auto-fit drafts | toggle | `autoFitDrafts` |  |
| `timesheet.draftExcluded` | Drafts › Never draft time for | text | `draftExcluded` |  |
| `timesheet.draftIgnoredFields` | Drafts › Ignore changes to | text | `draftIgnoredFields` |  |

## Connections

### Jira (`jira`)

| row | label | control | preference | shown when |
| --- | --- | --- | --- | --- |
| `jira.account` | Account › Account | account |  |  |
| `jira.syncEvery` | Sync › Sync every | select | `syncEveryMinutes` |  |
| `jira.syncOnWake` | Sync › Sync when the computer wakes | toggle | `syncOnWake` |  |

### Repositories (`repositories`)

| row | label | control | preference | shown when |
| --- | --- | --- | --- | --- |
| `repositories.repos` | Linked › Repositories | repos |  |  |
| `repositories.useCode` | Linked › Assistant reads their code | toggle | `useCode` |  |
| `repositories.commitEmails` | Linked › Your commit emails | text | `commitEmails` |  |
| `repositories.branchName` | Linked › Branch name | select | `branchName` |  |

### AI model (`model`)

| row | label | control | preference | shown when |
| --- | --- | --- | --- | --- |
| `model.provider` | Model › Provider | assistant |  |  |
| `model.baseUrl` | Model › Endpoint | assistant |  | `"endpoint"` |
| `model.apiKey` | Model › API key | assistant |  | `"apiKey"` |
| `model.model` | Model › Model | assistant |  | `"model"` |
| `model.download` | Model › Download | assistant |  | `"builtin"` |
| `model.builtinKeepLoaded` | Model › Keep loaded | select | `builtinKeepLoadedMinutes` | `"builtin"` |
| `model.privacy` | Model › What leaves this computer | assistant |  |  |

### Access (`access`)

| row | label | control | preference | shown when |
| --- | --- | --- | --- | --- |
| `access.mcpServer` | Local MCP server › Local MCP server | mcp-server |  |  |
| `access.mcpPort` | Local MCP server › Port | number | `mcpPort` |  |
| `access.list` | Who can act on your data › Access | access-list |  |  |
| `access.askBeforeChanges` | Who can act on your data › Ask before changes | toggle | `askBeforeChanges` |  |
| `access.allowJql` | Who can act on your data › Allow Jira searches | toggle | `allowJiraSearch` |  |
| `access.tools` | Who can act on your data › Tools | mcp-tools |  |  |
| `access.agentDefault` | Open in › Default app | select | `agentDefault` |  |
| `access.claudeCodeIn` | Open in › Claude Code opens in | segmented | `claudeCodeIn` |  |

### Plugins (`plugins`)

| row | label | control | preference | shown when |
| --- | --- | --- | --- | --- |
| `plugins.installed` | Installed › Plugins | plugin-list |  |  |
| `plugins.folder` | Installed › Plugins folder | button |  |  |
| `plugins.refresh` | Installed › Refresh | button |  |  |

## Data

### Data & privacy (`data`)

| row | label | control | preference | shown when |
| --- | --- | --- | --- | --- |
| `data.database` | Storage › Local database | button |  |  |
| `data.keepDays` | Storage › Keep history for | select | `keepDays` |  |
| `data.attachmentCache` | Storage › Attachment cache | attachment-cache |  |  |
| `data.clearData` | Storage › Clear data | clear-data |  |  |
| `data.reset` | Reset › Reset all settings | danger |  |  |
| `data.removeAll` | Reset › Sign out and remove all data | danger |  |  |

### About (`about`)

| row | label | control | preference | shown when |
| --- | --- | --- | --- | --- |
| `about.releaseNotes` |  › Release notes | button |  |  |
| `about.logs` |  › Logs | button |  |  |
| `about.reportIssue` |  › Report an issue | button |  |  |
| `about.licenses` |  › Licenses | licenses |  |  |
