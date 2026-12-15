# Commands

Every command (docs/commands.md), by the part of its id before the dot: where it runs, whether a caller outside Relay's windows (MCP, a plugin) may run it and by which effect (docs/security.md › Access), and its default shortcut. Made from the definitions by `npm run docs:reference`; never edited by hand (`npm run lint` fails when it's stale).

## accounts

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `accounts.add` | main | no |  | Add Jira account… |
| `accounts.cancelSwitch` | main | no |  | Cancel switching account |
| `accounts.removeShown` | main | no |  | Remove account data |
| `accounts.switchTo` | main | no |  | Switch account |

## actions

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `actions.run` | main | no |  | Run an action |

## activity

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `activity.openBranch` | main | no |  | Open branch in browser |
| `activity.openCommit` | main | no |  | Open commit in browser |
| `activity.refresh` | main | read |  | Refresh activity |

## agents

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `agents.logHandoff` | main | no |  | Note a handoff |
| `agents.open` | main | no |  | Open in another app |

## app

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `app.copyText` | main | no |  | Copy |
| `app.dismissToast` | main | no |  | Close message |
| `app.openExternal` | main | no |  | Open in browser |
| `app.openMainWindow` | main | no |  | Open Relay |
| `app.openSetupWindow` | main | no |  | Connect to Jira… |
| `app.redo` | main | no | `Mod+Shift+Z` | Redo |
| `app.reportIssue` | main | no |  | Report an issue… |
| `app.setTheme` | main | no |  | Theme |
| `app.showFinder` | main | no |  | Search from anywhere |
| `app.toast` | main | no |  | Show message |
| `app.undo` | main | no | `Mod+Z` | Undo |
| `app.undoSince` | main | no |  | Undo |
| `app.wentOnline` | main | no |  | Back online |

## assistant

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `assistant.addAsComment` | window | no |  | Add as comment |
| `assistant.addRepository` | main | no |  | Add repository… |
| `assistant.addToQuestion` | window | no |  | Add to question… |
| `assistant.answerApproval` | main | no |  | Answer the Assistant’s question |
| `assistant.answerRepoQuestion` | main | no |  | Use repository |
| `assistant.answerTargetQuestion` | main | no |  | Use issue |
| `assistant.answerWithoutCode` | main | no |  | Answer without code |
| `assistant.applyReplyDraft` | main | no |  | Apply reply draft |
| `assistant.applyReplyDraftSelected` | window | no | `Mod+Shift+Enter` | Apply reply draft |
| `assistant.changeRepoAnswer` | main | no |  | Change repository |
| `assistant.changeTargetAnswer` | main | no |  | Change issue |
| `assistant.close` | window | no |  | Close Assistant |
| `assistant.closeRun` | main | no |  | Close the chat’s tab |
| `assistant.deleteChat` | window | no | `Mod+Backspace` | Delete chat |
| `assistant.deleteFloatChat` | window | no |  | Delete chat |
| `assistant.discardReplyDraftSelected` | window | no | `Mod+Shift+Backspace` | Discard reply draft |
| `assistant.dropContext` | window | no |  | Remove context |
| `assistant.editQuestion` | window | no |  | Edit question |
| `assistant.editReplyDraftSelected` | window | no | `Mod+Shift+E` | Edit reply draft |
| `assistant.generateField` | main | no |  | Generate field |
| `assistant.history` | window | no |  | Chat history… |
| `assistant.linkRepoForQuestion` | main | no |  | Link a folder… |
| `assistant.minimize` | window | no |  | Minimize Assistant |
| `assistant.new` | window | no | `Mod+N` | New chat |
| `assistant.open` | window | no | `Mod+J` | Open the Assistant |
| `assistant.openChatInAgent` | window | no |  | Open this chat in another app |
| `assistant.openRun` | main | no |  | Show the chat’s tab |
| `assistant.pickRepositoryFolder` | main | no |  | Change repository folder… |
| `assistant.postAnswer` | main | no |  | Post answer as comment |
| `assistant.regenerate` | main | no |  | Regenerate |
| `assistant.regenerateSelected` | window | no | `Mod+Alt+R` | Regenerate |
| `assistant.removeRepository` | main | no |  | Remove repository |
| `assistant.repositoryStatus` | main | no |  | Check repositories |
| `assistant.retryRepoQuestion` | main | no |  | Look for the change again |
| `assistant.runSkill` | main | no |  | Run skill |
| `assistant.send` | main | no |  | Ask the Assistant |
| `assistant.setApiKey` | main | no |  | Set model API key |
| `assistant.skills` | window | no |  | Skills… |
| `assistant.skipRepoQuestion` | main | no |  | Skip repository |
| `assistant.startChat` | main | no |  | Start chat |
| `assistant.stop` | main | no |  | Stop Assistant |
| `assistant.stopSelected` | window | no | `Mod+.` | Stop Assistant |
| `assistant.testConnection` | main | no |  | Test model connection |
| `assistant.updateRepository` | main | no |  | Change repository |
| `assistant.warmUp` | main | no |  | Load the model |

## attachments

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `attachments.clearAll` | main | no |  | Clear attachment cache |
| `attachments.clearLarge` | main | no |  | Clear attachments over 5 MB |
| `attachments.clearOld` | main | no |  | Clear attachments older than 7 days |
| `attachments.copyImage` | main | no |  | Copy image |
| `attachments.openInJira` | main | no |  | Open attachment in Jira |

## automation

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `automation.delete` | window | no | `Mod+Backspace` | Delete |
| `automation.duplicate` | window | no | `Mod+D` | Duplicate |
| `automation.edit` | window | no |  | Edit |
| `automation.exportSelected` | window | no |  | Export… |
| `automation.import` | window | no |  | Import… |
| `automation.new` | window | no | `Mod+N` | New |
| `automation.restore` | window | no |  | Restore saved |
| `automation.save` | window | no | `Mod+S` | Save |

## browser

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `browser.act` | main | browser, left out: browser |  | Act on a browser page |
| `browser.allowSite` | main | setup, left out: browser |  | Let assistants act on a site |
| `browser.back` | main | browser, left out: browser |  | Go back in a browser tab |
| `browser.copyCapture` | main | no |  | Copy screenshot |
| `browser.forgetSite` | main | setup, left out: browser |  | Stop assistants acting on a site |
| `browser.install` | main | no |  | Connect Chrome extension |
| `browser.open` | main | browser, left out: browser |  | Open a page in the browser |
| `browser.openCapture` | main | no |  | Open capture |
| `browser.pageCall` | main | external, left out: browser |  | Run a page’s tool |
| `browser.pageTools` | main | read, left out: browser |  | Read a page’s tools |
| `browser.recordStart` | main | browser, left out: browser |  | Record a browser tab |
| `browser.recordStop` | main | no |  | Stop recording a browser tab |
| `browser.revealCapture` | main | no |  | Show screenshot file |
| `browser.screenshot` | main | no |  | Screenshot a browser tab |
| `browser.snapshot` | main | read, left out: browser |  | Read a browser page |
| `browser.tabs` | main | read, left out: browser |  | List browser tabs |
| `browser.videoStart` | main | browser, left out: browser |  | Record a video of a browser tab |
| `browser.videoStop` | main | no |  | Stop the video of a browser tab |
| `browser.waitForTools` | main | no |  | Wait for a page’s tools |
| `browser.waitForUser` | main | no |  | Wait for me in a browser tab |

## calendar

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `calendar.addDaysOff` | main | local |  | Mark as day off |
| `calendar.refreshFeed` | main | no |  | Refresh calendar feed |
| `calendar.removeDaysOff` | main | local |  | Not a day off |
| `calendar.setFeedUrl` | main | no |  | Set calendar feed |

## captures

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `captures.attach` | main | jira, left out: files |  | Attach capture to issue |
| `captures.attachSelected` | window | no |  | Attach to issue… |
| `captures.copySelected` | window | no | `Mod+C` | Copy screenshot |
| `captures.deleteSelected` | window | no | `Mod+Backspace` | Delete capture |
| `captures.openSelected` | window | no |  | Open capture |
| `captures.revealSelected` | window | no |  | Show capture file |
| `captures.showFolder` | main | no |  | Show captures folder |

## changes

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `changes.apply` | main | no |  | Apply changes |
| `changes.dismiss` | main | no |  | Dismiss changes |
| `changes.propose` | main | no |  | Propose changes |
| `changes.review` | window | no | `Mod+Alt+A` | Review proposed changes |

## comments

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `comments.attachFile` | window | no | `Mod+Alt+U` | Add file to comment… |
| `comments.delete` | main | no |  | Delete comment |
| `comments.edit` | window | no |  | Edit comment |
| `comments.reply` | window | no | `Alt+R` | Reply to comment |

## decisions

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `decisions.add` | main | no |  | Record decision |
| `decisions.change` | main | no |  | Edit decision |
| `decisions.delete` | main | no |  | Remove decision |
| `decisions.edit` | window | no |  | Edit decision… |
| `decisions.record` | window | no |  | Record as decision… |

## demo

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `demo.seed` | main | no |  | Seed demo data |

## epics

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `epics.choosePeople` | window | no | `Mod+Alt+F` | Filter by person… |
| `epics.clearPeople` | window | no |  | Clear filter |
| `epics.onlyMine` | window | no | `Alt+M` | Only mine |
| `epics.showAtRisk` | window | no |  | Epics at risk… |
| `epics.togglePerson` | window | no |  | Filter by person |

## errors

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `errors.clear` | main | no |  | Clear error log |
| `errors.copy` | main | no |  | Copy error details |
| `errors.copySelected` | window | no | `Mod+C` | Copy error details |
| `errors.delete` | main | no |  | Delete errors |
| `errors.deleteSelected` | window | no | `Mod+Backspace` | Delete error |
| `errors.discardChange` | window | no |  | Discard change |
| `errors.markSeen` | main | no |  | Mark errors as seen |
| `errors.openIssue` | window | no |  | Open issue |
| `errors.restartPlugin` | window | no |  | Restart plugin |
| `errors.retryChange` | window | no |  | Retry change |

## git

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `git.rescan` | main | no |  | Check repositories now |

## handover

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `handover.copy` | main | no |  | Copy handover |

## inbox

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `inbox.clearAll` | main | no |  | Clear all |
| `inbox.clearRead` | main | no | `Mod+Alt+Backspace` | Clear all read |
| `inbox.comment` | window | no | `Alt+C` | Comment |
| `inbox.dismiss` | main | local |  | Not mine |
| `inbox.dismissSelected` | window | no | `Alt+N` | Not mine |
| `inbox.done` | main | local |  | Done |
| `inbox.doneSelected` | window | no | `E` | Done |
| `inbox.markAllRead` | main | no | `Alt+Shift+U` | Mark all as read |
| `inbox.markAllUnread` | main | no |  | Mark all as unread |
| `inbox.markUnreadFrom` | main | no |  | Mark as unread from here |
| `inbox.reveal` | window | no |  | Show in Inbox |
| `inbox.setDisplay` | main | no |  | Inbox view options |
| `inbox.snooze` | main | local |  | Snooze |
| `inbox.snoozeSelected` | window | no | `H` | Snooze… |
| `inbox.snoozeSelectedUntil` | window | no |  | Snooze |
| `inbox.toggleRead` | main | no |  | Mark as read/unread |
| `inbox.toggleReadSelected` | window | no | `U` | Mark as read/unread |
| `inbox.toggleSnoozed` | window | no |  | Show snoozed |
| `inbox.wake` | main | local |  | Bring back |

## issues

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `issues.acceptSuggestion` | window | no |  | Accept suggestion |
| `issues.addBlocker` | window | no | `Alt+B` | Blocked by… |
| `issues.addFilter` | window | no | `Mod+Shift+F` | Filter issues… |
| `issues.addRelation` | window | no | `Mod+L` | Link to issue… |
| `issues.addWebLink` | window | no |  | Add web link… |
| `issues.askAssistant` | window | no |  | Ask the Assistant… |
| `issues.assignMany` | main | no |  | Assign issues |
| `issues.assignToMe` | main | no | `I` | Assign to me |
| `issues.attachFile` | window | no | `Mod+Shift+U` | Attach file… |
| `issues.calendarBy` | window | no |  | Calendar by |
| `issues.cancelFetchEverything` | main | no |  | Stop fetching everything |
| `issues.changeAssignee` | window | no | `A` | Change assignee… |
| `issues.changeDueDate` | window | no |  | Change due date… |
| `issues.changeEpic` | window | no | `Alt+E` | Change epic… |
| `issues.changeFixVersions` | window | no |  | Change fix version… |
| `issues.changeLabels` | window | no | `L` | Change labels… |
| `issues.changePoints` | window | no |  | Change points… |
| `issues.changePriority` | window | no | `P` | Change priority… |
| `issues.changeReporter` | window | no |  | Change reporter… |
| `issues.changeSprint` | window | no |  | Change sprint… |
| `issues.changeStartDate` | window | no |  | Change start date… |
| `issues.changeStatus` | window | no | `S` | Change status… |
| `issues.clearFilters` | main | no |  | Clear filters |
| `issues.clearFiltersSelected` | window | no |  | Clear filters |
| `issues.comment` | window | no |  | Comment |
| `issues.copyBranchName` | main | no |  | Copy branch name |
| `issues.copyKey` | main | no | `Mod+C` | Copy key |
| `issues.copyLink` | main | no | `Mod+Shift+C` | Copy link |
| `issues.create` | window | no | `Mod+N` | New issue… |
| `issues.createOptions` | main | no |  | New issue options |
| `issues.deleteAttachment` | main | no |  | Remove file |
| `issues.discardDraft` | main | no |  | Discard issue draft |
| `issues.discardDrafts` | main | no |  | Discard issue drafts |
| `issues.discardSuggestion` | window | no |  | Discard suggestion |
| `issues.dueDateEarlier` | main | no |  | Due a day earlier |
| `issues.dueDateLater` | main | no |  | Due a day later |
| `issues.editDescription` | window | no |  | Edit description |
| `issues.editField` | window | no |  | Edit field |
| `issues.editListMany` | main | no |  | Edit issues’ labels or fix versions |
| `issues.editSuggestion` | window | no |  | Edit suggestion first |
| `issues.fetchEverything` | main | no |  | Fetch everything for offline |
| `issues.generateField` | window | no |  | Generate with Assistant |
| `issues.jqlSearch` | main | no |  | Search Jira with JQL |
| `issues.linkMention` | main | no |  | Link mentioning issue |
| `issues.linkMentions` | window | no |  | Link an issue that mentions it… |
| `issues.lookup` | main | no |  | Look up issue in Jira |
| `issues.move` | main | jira |  | Move issue |
| `issues.moveAsks` | main | no |  | Move requirements |
| `issues.moveMany` | main | no |  | Move issues |
| `issues.moveNow` | main | jira |  | Move issue now |
| `issues.moveToColumn` | window | no |  | Move to column |
| `issues.moveWithFields` | window | no |  | Move… |
| `issues.newDraftKey` | main | no |  | New issue draft key |
| `issues.open` | window | no |  | Open |
| `issues.openInAgent` | window | no | `Mod+Shift+J` | Open in default app |
| `issues.openInBrowser` | main | no | `Mod+Enter` | Open in browser |
| `issues.openInTab` | window | no | `Mod+Alt+Enter` | Open in new tab |
| `issues.openWebLinks` | window | no |  | Open web links in browser |
| `issues.peek` | window | no | `Space` | Peek |
| `issues.priorities` | main | no |  | Priorities |
| `issues.publishDraft` | main | no |  | Publish issue draft |
| `issues.publishDraftAndOpen` | window | no |  | Publish issue draft |
| `issues.publishDrafts` | main | no |  | Publish issue drafts |
| `issues.refresh` | main | no |  | Refresh issues from Jira |
| `issues.removeRelation` | main | no |  | Remove link |
| `issues.removeWebLink` | main | no |  | Remove web link |
| `issues.rename` | window | no |  | Rename… |
| `issues.routes` | main | no |  | Status routes |
| `issues.runOnSelected` | window | no |  | On the shown issue |
| `issues.runSkill` | window | no |  | Run skill |
| `issues.setDisplay` | main | no |  | View options |
| `issues.setFieldMany` | main | no |  | Change issues’ field |
| `issues.setFilter` | main | no |  | Filter issues |
| `issues.showBoard` | window | no | `Mod+Alt+B` | As board |
| `issues.showCalendar` | window | no |  | As calendar |
| `issues.showFields` | window | no |  | More fields… |
| `issues.showList` | window | no | `Mod+Alt+L` | As list |
| `issues.showSuggestion` | window | no |  | Show in issue |
| `issues.showTimeline` | window | no | `Mod+Alt+T` | As timeline |
| `issues.sprintChoices` | main | read |  | Sprint choices |
| `issues.toggleCalendarEvents` | window | no |  | Calendar events |
| `issues.toggleFilter` | main | no |  | Filter issues |
| `issues.toggleOwnWorklogs` | main | no | `Mod+Alt+Y` | Show only my worklogs |
| `issues.toggleSortDirection` | window | no | `Mod+Shift+O` | Reverse sort order |
| `issues.toggleThreadOrder` | main | no | `Mod+Alt+O` | Reverse comments and activity order |
| `issues.transitions` | main | read |  | Status choices |
| `issues.unassign` | main | no |  | Unassign |
| `issues.versionChoices` | main | no |  | Fix version choices |

## jira

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `jira.backToStart` | main | no |  | Back |
| `jira.cancelSignIn` | main | no |  | Cancel |
| `jira.connectWithToken` | main | no |  | Connect |
| `jira.createToken` | main | no |  | Create API token… |
| `jira.disconnect` | main | no |  | Disconnect from Jira |
| `jira.enterToken` | main | no |  | Enter API token… |
| `jira.reconnect` | main | no |  | Reconnect to Jira… |
| `jira.reopenBrowser` | main | no |  | Open browser again |
| `jira.signIn` | main | no |  | Connect |

## list

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `list.clearSelection` | window | no | `Escape` | Deselect all |
| `list.toggleSelect` | window | no | `X` | Select/deselect |

## mcp

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `mcp.addClient` | main | no |  | Add MCP client |
| `mcp.copyConfig` | main | no |  | Copy MCP config |
| `mcp.regenerateToken` | main | no |  | Regenerate MCP token |
| `mcp.removeClient` | main | no |  | Remove MCP client |
| `mcp.renameClient` | main | no |  | Rename MCP client |
| `mcp.revealToken` | main | no |  | Copy MCP token |

## modules

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `modules.disable` | main | setup |  | Turn off feature |
| `modules.enable` | main | setup |  | Turn on feature |

## myWork

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `myWork.setView` | window | no |  | My work view |

## nav

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `nav.activity` | window | no |  | Activity |
| `nav.assistant` | window | no |  | Assistant |
| `nav.back` | window | no | `Mod+[` | Back |
| `nav.captures` | window | no |  | Captures |
| `nav.errors` | window | no |  | Errors |
| `nav.forward` | window | no | `Mod+]` | Forward |
| `nav.inbox` | window | no |  | Inbox |
| `nav.myWork` | window | no |  | My work |
| `nav.open` | window | no |  | Go to |
| `nav.playbooks` | window | no |  | Playbooks |
| `nav.recent` | window | no | `Mod+Shift+H` | Recently viewed |
| `nav.releases` | window | no |  | Releases |
| `nav.rememberSelection` | main | no |  | Remember selection |
| `nav.revisit` | window | no |  | Go back to |
| `nav.rules` | window | no |  | Rules |
| `nav.shown` | main | no |  | Page shown |
| `nav.skills` | window | no |  | Skills |
| `nav.timesheet` | window | no |  | Timesheet |
| `nav.triage` | window | no |  | Triage |

## notify

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `notify.dismiss` | main | no |  | Dismiss notice |
| `notify.post` | main | no |  | Notify |

## outbox

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `outbox.discard` | main | no |  | Discard change |
| `outbox.keepMine` | main | no |  | Keep mine |
| `outbox.retry` | main | no |  | Retry |
| `outbox.retryAll` | main | no |  | Send changes to Jira now |
| `outbox.sendNow` | main | no |  | Send waiting changes now |
| `outbox.showChanges` | window | no |  | Changes not in Jira… |

## page

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `page.closeFind` | window | no |  | Close find |
| `page.find` | window | no | `Mod+F` | Find… |
| `page.findNext` | window | no | `Mod+G` | Find next |
| `page.findPrevious` | window | no | `Mod+Shift+G` | Find previous |

## panel

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `panel.showEvent` | window | no |  | Show in side panel |

## people

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `people.search` | main | read |  | Find people |

## playbooks

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `playbooks.export` | main | no |  | Export playbooks… |
| `playbooks.open` | window | no |  | Run playbook… |
| `playbooks.pick` | window | no |  | Run a playbook… |
| `playbooks.plan` | main | read |  | Plan playbook |
| `playbooks.readImport` | main | no |  | Read playbooks file |
| `playbooks.run` | main | jira |  | Run playbook |
| `playbooks.runOffered` | main | no |  | Run offered playbook |
| `playbooks.setTrigger` | main | no |  | Set playbook trigger |
| `playbooks.toggleBranchTrigger` | window | no |  | Offer on a new branch |
| `playbooks.toggleMergeTrigger` | window | no |  | Offer on a merge |

## plugins

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `plugins.openFolder` | main | no |  | Open plugins folder |
| `plugins.previews` | main | no |  | Preview plugin setting choices |
| `plugins.refresh` | main | no |  | Refresh plugins |
| `plugins.restart` | main | no |  | Restart plugin |
| `plugins.run` | main | no |  | Run plugin command |
| `plugins.saveExport` | main | no |  | Save exported file as… |
| `plugins.saveSettings` | main | no |  | Save plugin settings |
| `plugins.setAccess` | main | no |  | Set plugin access |
| `plugins.settings` | window | no |  | Plugin settings… |
| `plugins.showExport` | window | no |  | Show exported file |

## projects

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `projects.choose` | window | no |  | Choose projects… |
| `projects.hide` | main | no |  | Hide project |
| `projects.pin` | main | no |  | Pin project |
| `projects.setHidden` | main | no |  | Show or hide projects |
| `projects.show` | main | no |  | Show project |
| `projects.unpin` | main | no |  | Unpin project |

## quickActions

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `quickActions.edit` | window | no |  | Edit quick actions… |

## reads

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `reads.stop` | main | no |  | Stop the data process |

## releases

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `releases.add` | main | no |  | Add to release |
| `releases.addSelected` | window | no | `Mod+Alt+Shift+V` | Add to this release |
| `releases.copyNotes` | main | no |  | Copy release notes |
| `releases.copyNotesSelected` | window | no | `Mod+Alt+Shift+L` | Copy release notes |
| `releases.moveToNext` | main | no |  | Move to next release |
| `releases.moveToNextSelected` | window | no | `Mod+Alt+V` | Move to next release |
| `releases.open` | window | no |  | Open release |
| `releases.reopen` | main | no |  | Reopen |
| `releases.reopenSelected` | window | no | `Mod+Alt+Shift+O` | Reopen |
| `releases.setNote` | main | no |  | Edit release note |
| `releases.showNotes` | window | no |  | Release notes… |

## repos

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `repos.setCommitEmails` | main | no |  | Set commit emails |

## rules

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `rules.approveAsk` | main | no |  | Approve the rule’s change |
| `rules.check` | main | read |  | Check rule |
| `rules.dismissAsk` | main | no |  | Dismiss the rule’s change |
| `rules.draft` | main | read |  | Draft rule |
| `rules.editTestingInstructions` | window | no |  | Testing instructions field… |
| `rules.export` | main | no |  | Export all rules… |
| `rules.findStatus` | main | no |  | Find status |
| `rules.forIssue` | window | no |  | Notify me when… |
| `rules.fromEvent` | window | no |  | Hide changes like this… |
| `rules.openDraft` | window | no |  | Edit rule draft |
| `rules.readImport` | main | no |  | Read rules file |
| `rules.resort` | window | no |  | Re-check Inbox |
| `rules.run` | main | read |  | Dry run rules |
| `rules.saveImpact` | main | no |  | What saving changes |
| `rules.toggle` | window | no | `Space` | Turn rule on/off |
| `rules.toggleRunAfterSync` | main | no |  | Run rules after sync |

## search

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `search.clearHistory` | main | no |  | Clear search history |
| `search.jira` | main | no |  | Search Jira |
| `search.open` | main | no | `Mod+Shift+K` | Search |
| `search.searchJiraShown` | window | no |  | Search Jira for this query |
| `search.show` | window | no |  | Show search |

## settings

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `settings.clearData` | main | no |  | Clear data |
| `settings.close` | window | no |  | Back to App |
| `settings.downloadJiraAgain` | main | no |  | Download Jira data again |
| `settings.open` | window | no | `Mod+,` | Settings… |
| `settings.removeAllData` | main | no |  | Sign out and remove all data |
| `settings.reset` | main | no |  | Reset all settings |
| `settings.set` | main | no |  | Change setting |
| `settings.setBackground` | main | no |  | Change background |
| `settings.showDatabase` | main | no |  | Show database file |
| `settings.showLogs` | main | no |  | Show log files |

## setup

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `setup.afterConnect` | main | no |  | Finish connecting |
| `setup.complete` | main | no |  | Continue |
| `setup.run` | main | no |  | Run setup… |
| `setup.skip` | main | no |  | Skip |

## sidebar

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `sidebar.collapseAll` | window | no |  | Collapse all |
| `sidebar.expandAll` | window | no |  | Expand all |

## skills

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `skills.export` | main | no |  | Export skills… |
| `skills.readImport` | main | no |  | Read skills file |
| `skills.restoreDefaults` | window | no |  | Restore default skills |
| `skills.startClean` | window | no |  | Start clean (remove default skills)… |

## standup

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `standup.copy` | main | no | `Mod+Shift+S` | Copy standup notes |
| `standup.show` | window | no |  | Show standup |
| `standup.signals` | window | no |  | Show the issue’s signals |

## sync

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `sync.dismiss` | main | no |  | Dismiss sync error |
| `sync.dismissAll` | main | no |  | Dismiss all |
| `sync.refresh` | main | no |  | Refresh from Jira |
| `sync.refreshAll` | main | read |  | Refresh all from Jira |
| `sync.retry` | main | no |  | Try again |
| `sync.retryFailed` | main | no |  | Retry failed syncs |

## tabs

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `tabs.close` | main | local | `Mod+W` | Close tab |
| `tabs.closeAll` | main | no |  | Close all tabs |
| `tabs.closeOthers` | main | no |  | Close other tabs |
| `tabs.forget` | main | no |  | Forget issue tabs |
| `tabs.move` | main | no |  | Move tab |
| `tabs.navigate` | main | no |  | Show page in tab |
| `tabs.new` | window | no | `Mod+T` | New tab |
| `tabs.next` | window | no | `Mod+Shift+]` | Next tab |
| `tabs.open` | main | local |  | Open in tab |
| `tabs.previous` | window | no | `Mod+Shift+[` | Previous tab |
| `tabs.renameIssue` | main | no |  | Rename issue tab |
| `tabs.reopen` | main | no | `Mod+Shift+T` | Reopen closed tab |
| `tabs.setPinned` | main | local |  | Pin |
| `tabs.show` | window | no |  | Show tab |
| `tabs.showAt` | window | no |  | Show tab |
| `tabs.showLast` | window | no | `Mod+9` | Last tab |
| `tabs.step` | main | no |  | Step tab history |
| `tabs.togglePin` | window | no | `Mod+Alt+P` | Pin/unpin tab |
| `tabs.visit` | main | no |  | Record viewed page |

## timeline

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `timeline.today` | window | no | `Mod+Alt+N` | Scroll timeline to today |
| `timeline.zoomFit` | window | no | `Mod+Alt+0` | Fit timeline to width |
| `timeline.zoomIn` | window | no | `Mod+Alt+=` | Zoom in on timeline |
| `timeline.zoomOut` | window | no | `Mod+Alt+-` | Zoom out on timeline |

## timers

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `timers.add` | main | no |  | Add timer time |
| `timers.addTime` | window | no |  | Add timer time… |
| `timers.adjust` | main | no |  | Adjust timer |
| `timers.hide` | main | no |  | Remove from timers |
| `timers.show` | window | no |  | Show timer in Timesheet |
| `timers.start` | main | local |  | Start timer |
| `timers.stop` | main | local |  | Stop timer |
| `timers.stopAll` | main | local |  | Stop all timers |
| `timers.switch` | main | local |  | Stop other timers |

## timesheet

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `timesheet.acceptAllDrafts` | window | no | `Alt+Shift+A` | Accept all timesheet drafts in view |
| `timesheet.acceptDrafts` | main | no |  | Accept timesheet drafts |
| `timesheet.acceptDraftsSelected` | window | no | `Alt+A` | Accept timesheet drafts |
| `timesheet.discardAllDrafts` | window | no | `Mod+Alt+Shift+Backspace` | Discard all timesheet drafts in view |
| `timesheet.discardDrafts` | main | no |  | Discard timesheet drafts |
| `timesheet.discardDraftsSelected` | window | no |  | Discard timesheet drafts |
| `timesheet.draftSignals` | window | no |  | Show the timesheet draft’s signals |
| `timesheet.draftsMenu` | window | no |  | Timesheet drafts… |
| `timesheet.editDraft` | window | no |  | Edit timesheet draft… |
| `timesheet.generate` | window | no | `Mod+Alt+G` | Create timesheet drafts |
| `timesheet.next` | window | no | `Alt+ArrowRight` | Next |
| `timesheet.pinDrafts` | main | no |  | Pin timesheet drafts |
| `timesheet.pinDraftsSelected` | window | no |  | Pin timesheet drafts |
| `timesheet.previous` | window | no | `Alt+ArrowLeft` | Previous |
| `timesheet.setDisplay` | main | no |  | Timesheet view options |
| `timesheet.showDay` | window | no | `Mod+Alt+E` | Day |
| `timesheet.showMonth` | window | no | `Mod+Alt+M` | Month |
| `timesheet.showWeek` | window | no | `Mod+Alt+W` | Week |
| `timesheet.today` | window | no | `Mod+Alt+N` | Today |
| `timesheet.toggleAutoFit` | main | no |  | Auto-fit timesheet drafts |
| `timesheet.unpinDrafts` | main | no |  | Unpin timesheet drafts |
| `timesheet.unpinDraftsSelected` | window | no |  | Unpin timesheet drafts |

## toolbars

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `toolbars.customize` | window | no |  | Customize toolbar… |
| `toolbars.setHidden` | main | no |  | Show or hide toolbar controls |

## triage

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `triage.accept` | main | no |  | Accept suggestion |
| `triage.acceptAll` | main | no | `Alt+Shift+Y` | Accept all suggestions |
| `triage.acceptAssignee` | main | no | `Alt+Shift+O` | Accept suggested assignee |
| `triage.acceptEpic` | main | no | `Alt+Shift+E` | Accept suggested epic |
| `triage.acceptSuggestions` | main | no | `Alt+Y` | Accept suggestions |
| `triage.dismiss` | main | no |  | Dismiss suggestion |
| `triage.dismissSuggestions` | main | no | `Alt+Shift+D` | Dismiss suggestions |

## updates

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `updates.check` | main | no |  | Check for updates… |
| `updates.download` | main | no |  | Download update |
| `updates.install` | main | no |  | Install update |
| `updates.openReleaseNotes` | main | no |  | Release notes |

## view

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `view.displayOptions` | window | no |  | View options… |
| `view.focusSearch` | window | no | `Mod+K` | Search or run command |
| `view.quickOpen` | window | no | `Mod+P` | Go to issue… |
| `view.refresh` | window | no | `Mod+R` | Refresh |
| `view.showSidePanel` | window | no |  | Show side panel |
| `view.togglePeek` | window | no |  | Show/hide peek |
| `view.toggleSidePanel` | window | no | `Mod+I` | Show/hide side panel |
| `view.toggleSidebar` | window | no | `Mod+\\` | Show/hide sidebar |
| `view.toggleSidebarClosed` | window | no | `Mod+Alt+Shift+\\` | Close sidebar completely |

## views

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `views.set` | main | no |  | Change view |
| `views.toggleFold` | main | no |  | Fold group |

## window

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `window.close` | main | no | `Mod+Shift+W` | Close window |

## worklogs

| command | host | outside callers | keys | title |
| --- | --- | --- | --- | --- |
| `worklogs.delete` | main | no | `Backspace` | Delete worklog |
| `worklogs.edit` | window | no |  | Edit worklog… |
| `worklogs.log` | window | no | `Mod+Shift+L` | Log time… |
| `worklogs.move` | main | no |  | Move worklog |
| `worklogs.resize` | main | no |  | Resize worklog |
