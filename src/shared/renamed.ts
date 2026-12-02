// Ids that were renamed, by their old id, in one table for every kind:
// commands (a saved shortcut, a plugin's `relay.run`, ⌘K's recents), MCP
// tools (a saved list of tools switched off), stored preferences' keys,
// Settings' sections and rows (a link saved before) and Open to's pages.
// Read where an old id may still come in (`renamedId`), never beside it.
//
// Each entry names the version that first shipped the new id (`since`). It
// goes once two more versions have shipped after it: by then the
// preferences that held it were saved again under the new one
// (renamed.test.ts fails while one is due). docs/plans/foundations.md ›
// Phase 3.

export type RenamedKind =
  | 'command'
  | 'tool'
  | 'preference'
  | 'settingsSection'
  | 'settingsRow'
  | 'page';

export interface Renamed {
  /** Its id now. */
  to: string;
  /** The version that first shipped `to`. */
  since: string;
}

/** Renamed ids, by kind, then by their old id. */
export const RENAMED: {
  readonly [K in RenamedKind]: Readonly<Record<string, Renamed>>;
} = {
  command: {
    // The overhaul's (docs/copy.md › Command naming): shortcuts and
    // settings saved before name them, a plugin's `relay.run`, ⌘K's recents.
    'rules.new': { to: 'automation.new', since: '1.0.4' },
    'rules.edit': { to: 'automation.edit', since: '1.0.4' },
    'rules.duplicate': { to: 'automation.duplicate', since: '1.0.4' },
    'rules.delete': { to: 'automation.delete', since: '1.0.4' },
    'rules.save': { to: 'automation.save', since: '1.0.4' },
    'rules.restore': { to: 'automation.restore', since: '1.0.4' },
    'rules.exportSelected': { to: 'automation.exportSelected', since: '1.0.4' },
    'rules.import': { to: 'automation.import', since: '1.0.4' },
    'skills.new': { to: 'automation.new', since: '1.0.4' },
    'skills.edit': { to: 'automation.edit', since: '1.0.4' },
    'skills.duplicate': { to: 'automation.duplicate', since: '1.0.4' },
    'skills.delete': { to: 'automation.delete', since: '1.0.4' },
    'skills.save': { to: 'automation.save', since: '1.0.4' },
    'skills.restore': { to: 'automation.restore', since: '1.0.4' },
    'skills.exportSelected': {
      to: 'automation.exportSelected',
      since: '1.0.4',
    },
    'skills.import': { to: 'automation.import', since: '1.0.4' },
    'playbooks.new': { to: 'automation.new', since: '1.0.4' },
    'playbooks.edit': { to: 'automation.edit', since: '1.0.4' },
    'playbooks.duplicate': { to: 'automation.duplicate', since: '1.0.4' },
    'playbooks.delete': { to: 'automation.delete', since: '1.0.4' },
    'playbooks.saveDraft': { to: 'automation.save', since: '1.0.4' },
    'playbooks.restore': { to: 'automation.restore', since: '1.0.4' },
    'playbooks.exportSelected': {
      to: 'automation.exportSelected',
      since: '1.0.4',
    },
    'playbooks.import': { to: 'automation.import', since: '1.0.4' },
    'issues.openChat': { to: 'assistant.open', since: '1.0.4' },
    'assistant.showChat': { to: 'assistant.open', since: '1.0.4' },
    'assistant.openChat': { to: 'assistant.open', since: '1.0.4' },
    'assistant.newChat': { to: 'assistant.new', since: '1.0.4' },
    'assistant.toggleFloat': { to: 'assistant.open', since: '1.0.4' },
    'assistant.chatAbout': { to: 'assistant.open', since: '1.0.4' },
    'assistant.showTab': { to: 'assistant.open', since: '1.0.4' },
    'assistant.openAsPage': { to: 'assistant.open#swap', since: '1.0.4' },
    'assistant.float': { to: 'assistant.open#swap', since: '1.0.4' },
    'assistant.newFloatChat': { to: 'assistant.new', since: '1.0.4' },
    'inbox.approveAsk': { to: 'rules.approveAsk', since: '1.0.4' },
    'issues.clearFilters': {
      to: 'issues.clearFiltersSelected',
      since: '1.0.4',
    },
    'issues.resetFilters': { to: 'issues.clearFilters', since: '1.0.4' },
    'accounts.switch1': { to: 'accounts.switchTo#1', since: '1.0.4' },
    'accounts.switch2': { to: 'accounts.switchTo#2', since: '1.0.4' },
    'accounts.switch3': { to: 'accounts.switchTo#3', since: '1.0.4' },
    'accounts.switch4': { to: 'accounts.switchTo#4', since: '1.0.4' },
    'accounts.switch5': { to: 'accounts.switchTo#5', since: '1.0.4' },
    'accounts.switch6': { to: 'accounts.switchTo#6', since: '1.0.4' },
    'accounts.switch7': { to: 'accounts.switchTo#7', since: '1.0.4' },
    'accounts.switch8': { to: 'accounts.switchTo#8', since: '1.0.4' },
    'accounts.switch9': { to: 'accounts.switchTo#9', since: '1.0.4' },
    'issue.openInBrowser': { to: 'issues.openInBrowser', since: '1.0.4' },
    'issue.open': { to: 'issues.open', since: '1.0.4' },
    'issue.peek': { to: 'issues.peek', since: '1.0.4' },
    'myWork.setView': { to: 'activity.setView', since: '1.0.4' },
    'issue.copyKey': { to: 'issues.copyKey', since: '1.0.4' },
    'issue.copyLink': { to: 'issues.copyLink', since: '1.0.4' },
    'issues.refresh': { to: 'sync.refreshAll', since: '1.0.4' },
    'issue.refresh': { to: 'issues.refresh', since: '1.0.4' },
    'assistant.startConversation': {
      to: 'assistant.startChat',
      since: '1.0.4',
    },
    'issue.openConversation': { to: 'assistant.open', since: '1.0.4' },
    'issue.runSkill': { to: 'issues.runSkill', since: '1.0.4' },
    'issue.askAssistant': { to: 'issues.askAssistant', since: '1.0.4' },
    'assistant.showConversation': { to: 'assistant.open', since: '1.0.4' },
    'issue.openInAgent': { to: 'issues.openInAgent', since: '1.0.4' },
    'assistant.applyShownDraft': {
      to: 'assistant.applyReplyDraftSelected',
      since: '1.0.4',
    },
    'assistant.editShownDraft': {
      to: 'assistant.editReplyDraftSelected',
      since: '1.0.4',
    },
    'assistant.discardShownDraft': {
      to: 'assistant.discardReplyDraftSelected',
      since: '1.0.4',
    },
    'assistant.regenerateShown': {
      to: 'assistant.regenerateSelected',
      since: '1.0.4',
    },
    'assistant.stopShown': { to: 'assistant.stopSelected', since: '1.0.4' },
    'assistant.openConversation': { to: 'assistant.open', since: '1.0.4' },
    'assistant.newConversation': { to: 'assistant.new', since: '1.0.4' },
    'assistant.deleteConversation': {
      to: 'assistant.deleteChat',
      since: '1.0.4',
    },
    'assistant.toggleSidebar': { to: 'assistant.open', since: '1.0.4' },
    'assistant.minimise': { to: 'assistant.minimize', since: '1.0.4' },
    'assistant.openInMain': { to: 'assistant.open#swap', since: '1.0.4' },
    'assistant.moveToSidebar': { to: 'assistant.open#swap', since: '1.0.4' },
    'assistant.newSidebarChat': { to: 'assistant.new', since: '1.0.4' },
    'assistant.deleteSidebarChat': {
      to: 'assistant.deleteFloatChat',
      since: '1.0.4',
    },
    'issue.generateField': { to: 'issues.generateField', since: '1.0.4' },
    'issue.acceptSuggestion': { to: 'issues.acceptSuggestion', since: '1.0.4' },
    'issue.editSuggestion': { to: 'issues.editSuggestion', since: '1.0.4' },
    'issue.discardSuggestion': {
      to: 'issues.discardSuggestion',
      since: '1.0.4',
    },
    'issue.showSuggestion': { to: 'issues.showSuggestion', since: '1.0.4' },
    'issue.comment': { to: 'issues.comment', since: '1.0.4' },
    'issue.changeStatus': { to: 'issues.changeStatus', since: '1.0.4' },
    'issue.moveWithFields': { to: 'issues.moveWithFields', since: '1.0.4' },
    'issue.moveToColumn': { to: 'issues.moveToColumn', since: '1.0.4' },
    'issue.moveToNextColumn': {
      to: 'issues.moveToColumn#next',
      since: '1.0.4',
    },
    'issue.moveToPreviousColumn': {
      to: 'issues.moveToColumn#previous',
      since: '1.0.4',
    },
    'issues.moveToNextColumn': {
      to: 'issues.moveToColumn#next',
      since: '1.0.4',
    },
    'issues.moveToPreviousColumn': {
      to: 'issues.moveToColumn#previous',
      since: '1.0.4',
    },
    'issue.changeAssignee': { to: 'issues.changeAssignee', since: '1.0.4' },
    'playbook.plan': { to: 'playbooks.plan', since: '1.0.4' },
    'playbook.run': { to: 'playbooks.run', since: '1.0.4' },
    'playbook.open': { to: 'playbooks.open', since: '1.0.4' },
    'issue.copyBranchName': { to: 'issues.copyBranchName', since: '1.0.4' },
    'playbook.pick': { to: 'playbooks.pick', since: '1.0.4' },
    'issue.routes': { to: 'issues.routes', since: '1.0.4' },
    'issue.moveTo': { to: 'issues.move', since: '1.0.4' },
    'issues.moveTo': { to: 'issues.move', since: '1.0.4' },
    'issue.move': { to: 'issues.move', since: '1.0.4' },
    'issue.changeSprint': { to: 'issues.changeSprint', since: '1.0.4' },
    'issue.changeFixVersions': {
      to: 'issues.changeFixVersions',
      since: '1.0.4',
    },
    'issue.changeReporter': { to: 'issues.changeReporter', since: '1.0.4' },
    'issue.changePoints': { to: 'issues.changePoints', since: '1.0.4' },
    'issue.changeLabels': { to: 'issues.changeLabels', since: '1.0.4' },
    'issue.changeDueDate': { to: 'issues.changeDueDate', since: '1.0.4' },
    'issue.dueDateEarlier': { to: 'issues.dueDateEarlier', since: '1.0.4' },
    'issue.dueDateLater': { to: 'issues.dueDateLater', since: '1.0.4' },
    'issue.changeStartDate': { to: 'issues.changeStartDate', since: '1.0.4' },
    'issue.showFields': { to: 'issues.showFields', since: '1.0.4' },
    'issue.create': { to: 'issues.create', since: '1.0.4' },
    'comment.reply': { to: 'comments.reply', since: '1.0.4' },
    'comment.attachFile': { to: 'comments.attachFile', since: '1.0.4' },
    'comment.edit': { to: 'comments.edit', since: '1.0.4' },
    'comment.delete': { to: 'comments.delete', since: '1.0.4' },
    'issue.rename': { to: 'issues.rename', since: '1.0.4' },
    'issue.editDescription': { to: 'issues.editDescription', since: '1.0.4' },
    'issue.editField': { to: 'issues.editField', since: '1.0.4' },
    'issue.changePriority': { to: 'issues.changePriority', since: '1.0.4' },
    'issue.changeEpic': { to: 'issues.changeEpic', since: '1.0.4' },
    'issue.addRelation': { to: 'issues.addRelation', since: '1.0.4' },
    'issue.addBlocker': { to: 'issues.addBlocker', since: '1.0.4' },
    'issue.attachFile': { to: 'issues.attachFile', since: '1.0.4' },
    'issue.removeAttachment': { to: 'issues.deleteAttachment', since: '1.0.4' },
    'issue.removeRelation': { to: 'issues.removeRelation', since: '1.0.4' },
    'issue.linkMention': { to: 'issues.linkMention', since: '1.0.4' },
    'issue.linkMentions': { to: 'issues.linkMentions', since: '1.0.4' },
    'worklog.log': { to: 'worklogs.log', since: '1.0.4' },
    'worklog.edit': { to: 'worklogs.edit', since: '1.0.4' },
    'worklog.delete': { to: 'worklogs.delete', since: '1.0.4' },
    'worklog.move': { to: 'worklogs.move', since: '1.0.4' },
    'worklog.resize': { to: 'worklogs.resize', since: '1.0.4' },
    'timer.start': { to: 'timers.start', since: '1.0.4' },
    'timer.switch': { to: 'timers.switch', since: '1.0.4' },
    'timer.stop': { to: 'timers.stop', since: '1.0.4' },
    'timer.stopAll': { to: 'timers.stopAll', since: '1.0.4' },
    'timer.adjust': { to: 'timers.adjust', since: '1.0.4' },
    'timer.discard': { to: 'timers.discard', since: '1.0.4' },
    'timer.addTime': { to: 'timers.addTime', since: '1.0.4' },
    'timer.show': { to: 'timers.show', since: '1.0.4' },
    'timer.hide': { to: 'timers.hide', since: '1.0.4' },
    'timer.add': { to: 'timers.add', since: '1.0.4' },
    'issue.assignToMe': { to: 'issues.assignToMe', since: '1.0.4' },
    'issue.publishDraft': { to: 'issues.publishDraft', since: '1.0.4' },
    'issue.publishDraftAndOpen': {
      to: 'issues.publishDraftAndOpen',
      since: '1.0.4',
    },
    'issue.discardDraft': { to: 'issues.discardDraft', since: '1.0.4' },
    'issue.publishDrafts': { to: 'issues.publishDrafts', since: '1.0.4' },
    'issue.discardDrafts': { to: 'issues.discardDrafts', since: '1.0.4' },
    'issue.assignMany': { to: 'issues.assignMany', since: '1.0.4' },
    'issue.setFieldMany': { to: 'issues.setFieldMany', since: '1.0.4' },
    'issue.editListMany': { to: 'issues.editListMany', since: '1.0.4' },
    'issue.moveMany': { to: 'issues.moveMany', since: '1.0.4' },
    'issue.unassign': { to: 'issues.unassign', since: '1.0.4' },
    'week.setDisplay': { to: 'timesheet.setDisplay', since: '1.0.4' },
    'issue.openInTab': { to: 'issues.openInTab', since: '1.0.4' },
    'view.toggleInspector': { to: 'view.toggleSidePanel', since: '1.0.4' },
    'decisions.edit': { to: 'decisions.change', since: '1.0.4' },
    'decisions.remove': { to: 'decisions.delete', since: '1.0.4' },
    'decisions.openEditor': { to: 'decisions.edit', since: '1.0.4' },
    'issue.runOnShown': { to: 'issues.runOnSelected', since: '1.0.4' },
    'view.showInspector': { to: 'view.showSidePanel', since: '1.0.4' },
    'inbox.done': { to: 'inbox.doneSelected', since: '1.0.4' },
    'inbox.dismiss': { to: 'inbox.dismissSelected', since: '1.0.4' },
    'inbox.snooze': { to: 'inbox.snoozeSelected', since: '1.0.4' },
    'inbox.snoozeWith': { to: 'inbox.snoozeSelectedUntil', since: '1.0.4' },
    'inbox.toggleRead': { to: 'inbox.toggleReadSelected', since: '1.0.4' },
    'inbox.toggleReadOf': { to: 'inbox.toggleRead', since: '1.0.4' },
    'epic.choosePeople': { to: 'epics.choosePeople', since: '1.0.4' },
    'epic.onlyMine': { to: 'epics.onlyMine', since: '1.0.4' },
    'epic.clearPeople': { to: 'epics.clearPeople', since: '1.0.4' },
    'epic.togglePerson': { to: 'epics.togglePerson', since: '1.0.4' },
    'issue.toggleThreadOrder': {
      to: 'issues.toggleThreadOrder',
      since: '1.0.4',
    },
    'issue.toggleOwnWorklogs': {
      to: 'issues.toggleOwnWorklogs',
      since: '1.0.4',
    },
    'week.previous': { to: 'timesheet.previous', since: '1.0.4' },
    'week.next': { to: 'timesheet.next', since: '1.0.4' },
    'week.today': { to: 'timesheet.today', since: '1.0.4' },
    'week.showDay': { to: 'timesheet.showDay', since: '1.0.4' },
    'week.showWeek': { to: 'timesheet.showWeek', since: '1.0.4' },
    'week.showMonth': { to: 'timesheet.showMonth', since: '1.0.4' },
    'week.toggleDisplayOptions': { to: 'view.displayOptions', since: '1.0.4' },
    // Phase 3 of the product overhaul: one id for one thing.
    'issues.toggleDisplayOptions': {
      to: 'view.displayOptions',
      since: '1.0.4',
    },
    'inbox.toggleDisplayOptions': { to: 'view.displayOptions', since: '1.0.4' },
    'timesheet.toggleDisplayOptions': {
      to: 'view.displayOptions',
      since: '1.0.4',
    },
    'tabs.closeActive': { to: 'tabs.close', since: '1.0.4' },
    'spotlight.toggle': { to: 'app.showFinder', since: '1.0.4' },
    // "Draft" is three things, each named: the Assistant's is a reply draft.
    'assistant.applyDraft': { to: 'assistant.applyReplyDraft', since: '1.0.4' },
    'assistant.applyDraftSelected': {
      to: 'assistant.applyReplyDraftSelected',
      since: '1.0.4',
    },
    'assistant.editDraftSelected': {
      to: 'assistant.editReplyDraftSelected',
      since: '1.0.4',
    },
    'assistant.discardDraftSelected': {
      to: 'assistant.discardReplyDraftSelected',
      since: '1.0.4',
    },
    'tabs.reopenClosed': { to: 'tabs.reopen', since: '1.0.4' },
    'issues.addRelationToRow': { to: 'issues.addRelation', since: '1.0.4' },
    'issue.addRelationToRow': { to: 'issues.addRelation', since: '1.0.4' },
    'errors.retry': { to: 'errors.retryChange', since: '1.0.4' },
    'errors.discard': { to: 'errors.discardChange', since: '1.0.4' },
    'triage.acceptAllShown': { to: 'triage.acceptAll', since: '1.0.4' },
    'triage.acceptAllSelected': { to: 'triage.acceptAll', since: '1.0.4' },
    'timesheet.acceptDrafts': {
      to: 'timesheet.acceptDraftsSelected',
      since: '1.0.4',
    },
    'timesheet.discardDrafts': {
      to: 'timesheet.discardDraftsSelected',
      since: '1.0.4',
    },
    'timesheet.pinDrafts': {
      to: 'timesheet.pinDraftsSelected',
      since: '1.0.4',
    },
    'timesheet.unpinDrafts': {
      to: 'timesheet.unpinDraftsSelected',
      since: '1.0.4',
    },
    'release.moveToNext': { to: 'releases.moveToNext', since: '1.0.4' },
    'release.addIssues': { to: 'releases.add', since: '1.0.4' },
    'release.reopen': { to: 'releases.reopen', since: '1.0.4' },
    'release.copyNotes': { to: 'releases.copyNotes', since: '1.0.4' },
    'release.editNote': { to: 'releases.setNote', since: '1.0.4' },
    'release.open': { to: 'releases.open', since: '1.0.4' },
    'release.moveSelectedToNext': {
      to: 'releases.moveToNextSelected',
      since: '1.0.4',
    },
    'release.addSelected': { to: 'releases.addSelected', since: '1.0.4' },
    'release.reopenSelected': { to: 'releases.reopenSelected', since: '1.0.4' },
    'release.copyShownNotes': {
      to: 'releases.copyNotesSelected',
      since: '1.0.4',
    },
  },
  tool: {
    // MCP tools' names before Nov 2026: a saved list of tools switched off.
    search: { to: 'search_all', since: '1.0.4' },
    jql_search: { to: 'search_jira', since: '1.0.4' },
    release_readiness: { to: 'get_release_readiness', since: '1.0.4' },
    triage_suggestions: { to: 'get_triage_suggestions', since: '1.0.4' },
    add_link: { to: 'add_web_link', since: '1.0.4' },
    remove_link: { to: 'remove_web_link', since: '1.0.4' },
    changes_propose: { to: 'propose_changes', since: '1.0.4' },
    get_comments: { to: 'get_issue_comments', since: '1.0.4' },
    inbox_mark_read: { to: 'mark_read', since: '1.0.4' },
    inbox_mark_unread: { to: 'mark_unread', since: '1.0.4' },
    inbox_done: { to: 'mark_done', since: '1.0.4' },
    inbox_dismiss: { to: 'mark_not_mine', since: '1.0.4' },
    inbox_snooze: { to: 'snooze', since: '1.0.4' },
    inbox_wake: { to: 'bring_back', since: '1.0.4' },
    log_work: { to: 'add_worklog', since: '1.0.4' },
    handover: { to: 'get_handover', since: '1.0.4' },
    rules_list: { to: 'list_rules', since: '1.0.4' },
    rules_get: { to: 'get_rule', since: '1.0.4' },
    rules_export: { to: 'export_rules', since: '1.0.4' },
    rules_history: { to: 'get_rule_history', since: '1.0.4' },
    rules_run: { to: 'preview_rules', since: '1.0.4' },
    rules_find_status: { to: 'find_status', since: '1.0.4' },
    rules_draft: { to: 'draft_rule', since: '1.0.4' },
    rules_check: { to: 'check_rule', since: '1.0.4' },
    rules_save: { to: 'save_rule', since: '1.0.4' },
    rules_delete: { to: 'delete_rules', since: '1.0.4' },
    rules_toggle: { to: 'set_rules_enabled', since: '1.0.4' },
    rules_reorder: { to: 'reorder_rules', since: '1.0.4' },
    rules_import: { to: 'import_rules', since: '1.0.4' },
    rules_resort: { to: 'apply_rules', since: '1.0.4' },
    tabs_list: { to: 'list_tabs', since: '1.0.4' },
    tabs_open: { to: 'open_tabs', since: '1.0.4' },
    tabs_close: { to: 'close_tabs', since: '1.0.4' },
    tabs_pin: { to: 'pin_tabs', since: '1.0.4' },
    skills_list: { to: 'list_skills', since: '1.0.4' },
    skills_save: { to: 'save_skill', since: '1.0.4' },
    skills_delete: { to: 'delete_skills', since: '1.0.4' },
    chats_list: { to: 'list_chats', since: '1.0.4' },
    chats_get: { to: 'get_chat', since: '1.0.4' },
    chats_delete: { to: 'delete_chats', since: '1.0.4' },
    decisions_list: { to: 'list_decisions', since: '1.0.4' },
    decisions_add: { to: 'add_decision', since: '1.0.4' },
    timers_list: { to: 'list_timers', since: '1.0.4' },
    timer_start: { to: 'start_timer', since: '1.0.4' },
    timer_stop: { to: 'stop_timer', since: '1.0.4' },
    playbooks_list: { to: 'list_playbooks', since: '1.0.4' },
    playbook_plan: { to: 'plan_playbook', since: '1.0.4' },
    settings_get: { to: 'get_settings', since: '1.0.4' },
  },
  settingsSection: {
    // Sections that are gone, and where their rows went: `settings.open`
    // with an old id (a link saved before) opens the new one.
    advanced: { to: 'appearance', since: '1.0.4' },
    flow: { to: 'general', since: '1.0.4' },
    assistant: { to: 'access', since: '1.0.4' },
    integrations: { to: 'access', since: '1.0.4' },
    // `plugins` went into Access in 1.0.4 and is a section again (its folder).
  },
  settingsRow: {
    // Rows that moved: `settings.open { row }` with an old id lights the
    // row where it went.
    'general.spotlightShortcut': {
      to: 'keyboard.spotlightShortcut',
      since: '1.0.4',
    },
    'general.weekStartsOn': { to: 'schedule.weekStartsOn', since: '1.0.4' },
    'general.timeFormat': { to: 'schedule.timeFormat', since: '1.0.4' },
    'general.workingHours': { to: 'schedule.workingHours', since: '1.0.4' },
    'general.breakMinutes': { to: 'schedule.breakMinutes', since: '1.0.4' },
    'general.workingDays': { to: 'schedule.workingDays', since: '1.0.4' },
    'general.daysOff': { to: 'schedule.daysOff', since: '1.0.4' },
    'general.calendarFeed': { to: 'schedule.calendarFeed', since: '1.0.4' },
    'general.calendarFeedStatus': {
      to: 'schedule.calendarFeed',
      since: '1.0.4',
    },
    'advanced.windowFrame': { to: 'appearance.windowFrame', since: '1.0.4' },
    'jira.keepDays': { to: 'data.keepDays', since: '1.0.4' },
    'assistant.useCode': { to: 'repositories.useCode', since: '1.0.4' },
    'assistant.access': { to: 'access.list', since: '1.0.4' },
    'assistant.askBeforeWrite': {
      to: 'access.askBeforeChanges',
      since: '1.0.4',
    },
    'integrations.mcpMode': { to: 'access.mcpServer', since: '1.0.4' },
    'integrations.mcpStatus': { to: 'access.mcpServer', since: '1.0.4' },
    'integrations.mcpAskBeforeWrite': {
      to: 'access.askBeforeChanges',
      since: '1.0.4',
    },
    'integrations.mcpAllowJql': { to: 'access.allowJql', since: '1.0.4' },
    'integrations.mcpPort': { to: 'access.mcpPort', since: '1.0.4' },
    'integrations.mcpClients': { to: 'access.list', since: '1.0.4' },
    'integrations.mcpTools': { to: 'access.tools', since: '1.0.4' },
    'integrations.agentDefault': { to: 'access.agentDefault', since: '1.0.4' },
    'integrations.claudeCodeIn': { to: 'access.claudeCodeIn', since: '1.0.4' },
    'plugins.list': { to: 'plugins.installed', since: '1.0.4' },
    'model.status': { to: 'model.provider', since: '1.0.4' },
    'data.cacheAttachments': { to: 'data.attachmentCache', since: '1.0.4' },
    'data.attachmentsMaxMB': { to: 'data.attachmentCache', since: '1.0.4' },
  },
  page: {
    // Open to's pages as saved before they moved: the Rules page was Flow,
    // Inbox and the Timesheet were `needs-me` and `week`.
    flow: { to: 'rules', since: '1.0.4' },
    'needs-me': { to: 'inbox', since: '1.0.4' },
    week: { to: 'timesheet', since: '1.0.4' },
  },
  preference: {
    // Settings › Access's, renamed with it.
    mcpAllowJql: { to: 'allowJiraSearch', since: '1.0.4' },
    mcpDisabledTools: { to: 'disabledTools', since: '1.0.4' },
  },
};

/** Renames by pattern, applied before the table: a whole family at once. */
export const RENAMED_PATTERNS: readonly {
  kind: RenamedKind;
  from: RegExp;
  to: string;
  since: string;
}[] = [
  // Skills were recipes (`recipes.new`, `assistant.runRecipe`, ...).
  { kind: 'command', from: /Recipe/g, to: 'Skill', since: '1.0.4' },
  { kind: 'command', from: /recipe/g, to: 'skill', since: '1.0.4' },
  // The skills_ tools were recipes_.
  { kind: 'tool', from: /^recipes_/, to: 'skills_', since: '1.0.4' },
];

/** An id as it is now: renamed by its pattern, then by the table; else as it is. */
export function renamedId(kind: RenamedKind, id: string): string {
  const patterned = RENAMED_PATTERNS.filter((one) => one.kind === kind).reduce(
    (now, one) => now.replace(one.from, one.to),
    id,
  );
  return RENAMED[kind][patterned]?.to ?? patterned;
}

/**
 * An object's keys as they are now: an old key moves to its new name unless
 * the new one is there already.
 */
export function renamedKeys(
  kind: RenamedKind,
  value: Record<string, unknown>,
): Record<string, unknown> {
  const result = { ...value };
  for (const [from, { to }] of Object.entries(RENAMED[kind])) {
    if (!(from in result)) continue;
    if (!(to in result)) result[to] = result[from];
    delete result[from];
  }
  return result;
}
