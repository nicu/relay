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

### Features (`features`)

| row | label | control | preference | shown when |
| --- | --- | --- | --- | --- |
| `features.roles` |  › Choose by role | button |  |  |
| `features.triage` |  › Triage | module |  |  |
| `features.releases` |  › Releases | module |  |  |
| `features.standup` |  › Standup and handover | module |  |  |
| `features.rules` |  › Rules | module |  |  |
| `features.playbooks` |  › Playbooks | module |  |  |
| `features.assistant` |  › Assistant | module |  |  |
| `features.aiApps` |  › AI apps | module |  |  |
| `features.plugins` |  › Plugins | module |  |  |
| `features.activity` |  › Activity | module |  |  |

### Appearance (`appearance`)

| row | label | control | preference | shown when |
| --- | --- | --- | --- | --- |
| `appearance.theme` | Theme › Theme | themes |  |  |
| `appearance.seed` | Theme › Colour | seed |  |  |
| `appearance.darkBackground` | Theme › Dark background | background |  | `"presetTheme"` |
| `appearance.lightBackground` | Theme › Light background | background |  | `"presetTheme"` |
| `appearance.customBackground` | Theme › Page | colour | `customBackground` | `"customTheme"` |
| `appearance.contrast` | Theme › Contrast | slider | `contrast` |  |
| `appearance.panelTone` | Theme › Side panel tone | segmented | `panelTone` |  |
| `appearance.clay` | Theme › Clay | toggle | `clay` |  |
| `appearance.frameBackground` | Window frame › Frame | colour | `frameBackground` | `"customTheme"` |
| `appearance.frameAccent` | Window frame › Frame accent | seed | `frameAccent` | `"customTheme"` |
| `appearance.frameContrast` | Window frame › Frame contrast | slider | `frameContrast` | `"customTheme"` |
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

## Automation

### Rules (`rules`)

Its own page, shown with the settings sidebar.

### Playbooks (`playbooks`)

Its own page, shown with the settings sidebar.

### Skills (`skills`)

Its own page, shown with the settings sidebar.

### Trusted sites (`sites`)

| row | label | control | preference | shown when |
| --- | --- | --- | --- | --- |
| `sites.list` |  › Websites | browser-sites |  | `"browserSites"` |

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
| `model.privacy` | Model › What leaves this computer | assistant |  |  |
| `model.agentDefault` | Open in › Default app | select | `agentDefault` |  |
| `model.claudeCodeIn` | Open in › Claude Code opens in | segmented | `claudeCodeIn` |  |

### Access (`access`)

| row | label | control | preference | shown when |
| --- | --- | --- | --- | --- |
| `access.level` | Who can act on your data › AI apps | access-level |  |  |
| `access.askBeforeChanges` | Who can act on your data › Ask before changes | toggle | `askBeforeChanges` |  |
| `access.allowJql` | Who can act on your data › Allow Jira searches | toggle | `allowJiraSearch` |  |
| `access.mcpServer` | Local MCP server › Local MCP server | mcp-server |  |  |
| `access.mcpPort` | Local MCP server › Port | number | `mcpPort` | `"mcpServer"` |
| `access.list` | Local MCP server › Apps | access-list |  |  |

### Plugins (`plugins`)

| row | label | control | preference | shown when |
| --- | --- | --- | --- | --- |
| `plugins.installed` | Installed › Plugins | plugin-list |  |  |
| `plugins.folder` | Installed › Plugins folder | button |  |  |
| `plugins.refresh` | Installed › Refresh | button |  |  |

## Diagnostics

### Errors (`errors`)

Its own page, shown with the settings sidebar.

### Captures (`captures`)

Its own page, shown with the settings sidebar.

### Activity (`activity`)

Its own page, shown with the settings sidebar.

## Data

### Data & privacy (`data`)

| row | label | control | preference | shown when |
| --- | --- | --- | --- | --- |
| `data.database` | Storage › Local database | button |  |  |
| `data.downloadJiraAgain` | Storage › Download Jira data again | danger |  |  |
| `data.reset` | Reset › Reset all settings | danger |  |  |
| `data.removeAll` | Reset › Sign out and remove all data | danger |  |  |

### About (`about`)

| row | label | control | preference | shown when |
| --- | --- | --- | --- | --- |
| `about.releaseNotes` |  › Release notes | button |  |  |
| `about.logs` |  › Logs | button |  |  |
| `about.reportIssue` |  › Report an issue | button |  |  |
| `about.licenses` |  › Licenses | licenses |  |  |
