# Queries and mutations

Every query and mutation (docs/data-layer.md): what an outside caller may do with it, the tables a query reads (a window reads it again when one is written), and whether the read worker answers it. Made from the definitions by `npm run docs:reference`; never edited by hand (`npm run lint` fails when it's stale).

## Queries

| query | access | reads | read worker |
| --- | --- | --- | --- |
| `activity` | read | `activity_events`, `git_commits`, `inbox_events`, `issues`, `settings`, `sync_state`, `worklogs` |  |
| `captures` | left out: records | `captures` |  |
| `changeSets` | left out: review | `change_sets` | yes |
| `comments` | read | `issue_comments`, `issues`, `settings`, `sync_state` | yes |
| `conversation` | read | `conversations`, `conversation_messages` | yes |
| `conversations` | read | `conversation_messages`, `conversations`, `error_log`, `rules` | yes |
| `decisions` | read | `decisions` | yes |
| `epicPage` | read | `issue_development`, `issue_lists`, `issues`, `outbox`, `settings`, `sync_state` | yes |
| `errors` | read | `error_log` | yes |
| `findIssues` | read | `issues` | yes |
| `handover` | read | `calendar`, `inbox_events`, `issue_comments`, `issue_development`, `issue_lists`, `issue_people`, `issue_worklogs`, `issues`, `outbox_ids`, `settings` |  |
| `inbox` | read | `event_levels`, `inbox_events`, `inbox_state`, `issues`, `rule_asks`, `rule_matches`, `rules`, `settings`, `sync_state`, `worklogs` |  |
| `issueActivity` | read | `event_levels`, `inbox_events`, `sync_state` | yes |
| `issueDetails` | read | `event_levels`, `inbox_events`, `issue_attachments`, `issue_comments`, `issue_details`, `issue_development`, `issue_local_links`, `issue_remote_links`, `issue_seen`, `issue_transitions`, `issue_worklogs`, `issues`, `outbox`, `outbox_ids`, `settings`, `sync_state` | yes |
| `issueFieldAssistant` | left out: window | `conversation_messages`, `conversations` |  |
| `issueFields` | read | `issue_seen`, `issue_transitions`, `issues`, `outbox`, `settings`, `sync_state` | yes |
| `issueList` | read | `inbox_events`, `issue_development`, `issue_lists`, `issue_seen`, `issues`, `outbox`, `settings`, `sync_state` | yes |
| `issueMentions` | read | `issue_comments`, `issue_details`, `issue_mentions`, `issues` | yes |
| `issueRichFields` | read | `issue_details`, `outbox` | yes |
| `issueTimes` | read | `activity_events`, `inbox_events`, `issues`, `project_statuses`, `settings`, `sync_state` | yes |
| `mcpRequests` | left out: review | `mcp_requests`, `rules` | yes |
| `notifications` | read | `issues`, `notifications`, `sync_state` | yes |
| `people` | read | `issue_comments`, `issue_people`, `issue_worklogs` | yes |
| `person` | read | `issue_comments`, `issue_people`, `issue_worklogs` | yes |
| `projectPage` | read | `issue_development`, `issue_lists`, `issues`, `outbox`, `settings`, `sync_state` | yes |
| `projectStatuses` | read | `project_statuses`, `sync_state` | yes |
| `releaseLanes` | read | `issue_development`, `issue_lists`, `issues`, `outbox`, `settings`, `sync_state` | yes |
| `releasePage` | read | `inbox_events`, `issue_development`, `issue_lists`, `issue_seen`, `issues`, `outbox`, `release_notes`, `settings`, `sync_state` | yes |
| `releaseReadiness` | read | `issue_development`, `issue_lists`, `issues`, `outbox`, `release_notes`, `settings`, `sync_state` | yes |
| `releaseRoadmap` | read | `issue_development`, `issue_lists`, `issue_seen`, `issues`, `outbox`, `settings`, `sync_state` | yes |
| `releases` | read | `settings` | yes |
| `richTextFields` | read | `settings`, `sync_state` | yes |
| `ruleAsks` | left out: review | `rule_asks`, `rules` | yes |
| `ruleRuns` | read | `rule_runs`, `sync_state` | yes |
| `rules` | read | `rule_runs`, `rules`, `sync_state` | yes |
| `searchComments` | read | `issue_comments`, `issue_details`, `issue_people`, `issue_search`, `issue_worked_on`, `issues`, `settings`, `worklogs` | yes |
| `searchDecisions` | read | `decisions` | yes |
| `searchIssues` | read | `issue_comments`, `issue_people`, `issue_search`, `issue_worked_on`, `issues`, `settings`, `sync_state`, `worklogs` | yes |
| `settingsInfo` | left out: window | `files`, `issue_lists`, `issues`, `rules`, `settings`, `sync_state` |  |
| `skills` | read | `skill_defaults_removed`, `skills` | yes |
| `standup` | read | `activity_events`, `calendar`, `git_commits`, `inbox_events`, `issue_lists`, `issues`, `settings`, `sync_state`, `worklogs` |  |
| `standupIssues` | read | `activity_events`, `calendar`, `git_commits`, `inbox_events`, `issue_lists`, `issues`, `settings`, `sync_state`, `worklogs` |  |
| `statusHistory` | read | `issue_lists`, `issue_status_history`, `issues`, `sync_state` | yes |
| `triageSuggestions` | read | `issue_lists`, `issue_mentions`, `issue_people`, `issues`, `settings`, `triage_dismissed` |  |
| `workedOn` | read | `activity_events`, `git_commits`, `inbox_events`, `issues`, `settings`, `sync_state`, `worklogs` |  |
| `worklog` | read | `issues`, `outbox`, `worklogs` |  |
| `worklogDraft` | read | `timer_entries`, `worklog_drafts` |  |
| `worklogDrafts` | read | `timer_entries`, `worklog_drafts` |  |
| `worklogDraftsStatus` | read | `draft_runs` |  |
| `worklogs` | read | `issues`, `outbox`, `sync_state`, `worklogs` | yes |

## Mutations

| mutation | effect | outside callers |
| --- | --- | --- |
| `captureDelete` | local | left out: records |
| `changeSetApply` | jira | left out: review |
| `changeSetDismiss` | local | left out: review |
| `conversationDelete` | setup | yes |
| `conversationUpdate` | setup | left out: records |
| `decisionAdd` | local | yes |
| `decisionEdit` | local | yes |
| `decisionRemove` | local | left out: records |
| `errorDelete` | local | left out: records |
| `errorsClear` | local | left out: records |
| `inboxClear` | local | left out: command |
| `inboxClearAll` | local | left out: window |
| `inboxMarkAll` | local | left out: window |
| `inboxMarkRead` | local | yes |
| `inboxMarkUnread` | local | yes |
| `inboxSnooze` | local | left out: command |
| `inboxWake` | local | left out: command |
| `issueAssign` | jira | yes |
| `issueAttachmentAdd` | jira | left out: files |
| `issueAttachmentHold` | jira | left out: files |
| `issueAttachmentRemove` | jira | yes |
| `issueCommentAdd` | jira | yes |
| `issueCommentDelete` | jira | yes |
| `issueCommentEdit` | jira | yes |
| `issueCreate` | jira | yes |
| `issueDraftDiscard` | draft | yes |
| `issueDraftPublish` | jira | yes |
| `issueLinkAdd` | jira | yes |
| `issueLinkRemove` | jira | yes |
| `issueMarkSeen` | local | left out: window |
| `issueRelationAdd` | jira | yes |
| `issueRelationRemove` | jira | yes |
| `issueSetField` | jira | yes |
| `issueTransition` | jira | yes |
| `mcpRequestApprove` | jira | left out: review |
| `mcpRequestDeny` | local | left out: review |
| `messageDelete` | setup | left out: records |
| `messageDraftEdit` | local | left out: records |
| `messageDraftState` | local | left out: records |
| `messageRuleState` | local | left out: records |
| `playbookDelete` | setup | left out: library |
| `playbookReorder` | setup | left out: library |
| `playbookSave` | setup | left out: library |
| `playbooksImport` | setup | left out: library |
| `releaseNoteEdit` | local | yes |
| `ruleAskDismiss` | local | left out: review |
| `ruleCreate` | setup | yes |
| `ruleDelete` | setup | yes |
| `ruleDuplicate` | setup | left out: library |
| `ruleReorder` | setup | yes |
| `ruleReplaceStatus` | setup | left out: library |
| `ruleReset` | setup | left out: library |
| `ruleSave` | setup | yes |
| `rulesImport` | setup | yes |
| `rulesResort` | setup | yes |
| `ruleToggle` | setup | yes |
| `skillCreate` | setup | yes |
| `skillDelete` | setup | yes |
| `skillDuplicate` | setup | left out: library |
| `skillReorder` | setup | left out: library |
| `skillRestoreDefaults` | setup | left out: library |
| `skillSave` | setup | yes |
| `skillsImport` | setup | left out: library |
| `skillStartClean` | setup | left out: library |
| `timerAdd` | local | yes |
| `timerAdjust` | local | yes |
| `timerDiscard` | local | left out: window |
| `timerHide` | local | left out: window |
| `timerStart` | local | yes |
| `timerStop` | local | yes |
| `triageDismiss` | local | left out: window |
| `worklogAdd` | jira | yes |
| `worklogDelete` | jira | yes |
| `worklogDraftsAccept` | jira | yes |
| `worklogDraftsAdd` | draft | yes |
| `worklogDraftsDiscard` | draft | yes |
| `worklogDraftsGenerate` | draft | yes |
| `worklogDraftsMove` | draft | left out: window |
| `worklogDraftsPin` | draft | left out: window |
| `worklogEdit` | jira | yes |
| `worklogMove` | jira | yes |
