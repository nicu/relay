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
    'rules.new': { to: 'automation.new', since: '1.1.0' },
    'rules.edit': { to: 'automation.edit', since: '1.1.0' },
    'rules.duplicate': { to: 'automation.duplicate', since: '1.1.0' },
    'rules.delete': { to: 'automation.delete', since: '1.1.0' },
    'rules.save': { to: 'automation.save', since: '1.1.0' },
    'rules.restore': { to: 'automation.restore', since: '1.1.0' },
    'rules.exportSelected': { to: 'automation.exportSelected', since: '1.1.0' },
    'rules.import': { to: 'automation.import', since: '1.1.0' },
    'skills.new': { to: 'automation.new', since: '1.1.0' },
    'skills.edit': { to: 'automation.edit', since: '1.1.0' },
    'skills.duplicate': { to: 'automation.duplicate', since: '1.1.0' },
    'skills.delete': { to: 'automation.delete', since: '1.1.0' },
    'skills.save': { to: 'automation.save', since: '1.1.0' },
    'skills.restore': { to: 'automation.restore', since: '1.1.0' },
    'skills.exportSelected': {
      to: 'automation.exportSelected',
      since: '1.1.0',
    },
    'skills.import': { to: 'automation.import', since: '1.1.0' },
    'playbooks.new': { to: 'automation.new', since: '1.1.0' },
    'playbooks.edit': { to: 'automation.edit', since: '1.1.0' },
    'playbooks.duplicate': { to: 'automation.duplicate', since: '1.1.0' },
    'playbooks.delete': { to: 'automation.delete', since: '1.1.0' },
    'playbooks.saveDraft': { to: 'automation.save', since: '1.1.0' },
    'playbooks.restore': { to: 'automation.restore', since: '1.1.0' },
    'playbooks.exportSelected': {
      to: 'automation.exportSelected',
      since: '1.1.0',
    },
    'playbooks.import': { to: 'automation.import', since: '1.1.0' },
    'issues.openChat': { to: 'assistant.open', since: '1.1.0' },
    'assistant.showChat': { to: 'assistant.open', since: '1.1.0' },
    'assistant.openChat': { to: 'assistant.open', since: '1.1.0' },
    'assistant.newChat': { to: 'assistant.new', since: '1.1.0' },
    'assistant.toggleFloat': { to: 'assistant.open', since: '1.1.0' },
    'assistant.chatAbout': { to: 'assistant.open', since: '1.1.0' },
    'assistant.showTab': { to: 'assistant.open', since: '1.1.0' },
    'assistant.openAsPage': { to: 'assistant.open#swap', since: '1.1.0' },
    'assistant.float': { to: 'assistant.open#swap', since: '1.1.0' },
    'assistant.newFloatChat': { to: 'assistant.new', since: '1.1.0' },
    'inbox.approveAsk': { to: 'rules.approveAsk', since: '1.1.0' },
    'issues.clearFilters': {
      to: 'issues.clearFiltersSelected',
      since: '1.1.0',
    },
    'issues.resetFilters': { to: 'issues.clearFilters', since: '1.1.0' },
    'accounts.switch1': { to: 'accounts.switchTo#1', since: '1.1.0' },
    'accounts.switch2': { to: 'accounts.switchTo#2', since: '1.1.0' },
    'accounts.switch3': { to: 'accounts.switchTo#3', since: '1.1.0' },
    'accounts.switch4': { to: 'accounts.switchTo#4', since: '1.1.0' },
    'accounts.switch5': { to: 'accounts.switchTo#5', since: '1.1.0' },
    'accounts.switch6': { to: 'accounts.switchTo#6', since: '1.1.0' },
    'accounts.switch7': { to: 'accounts.switchTo#7', since: '1.1.0' },
    'accounts.switch8': { to: 'accounts.switchTo#8', since: '1.1.0' },
    'accounts.switch9': { to: 'accounts.switchTo#9', since: '1.1.0' },
    'issue.openInBrowser': { to: 'issues.openInBrowser', since: '1.1.0' },
    'issue.open': { to: 'issues.open', since: '1.1.0' },
    'issue.peek': { to: 'issues.peek', since: '1.1.0' },
    'issue.copyKey': { to: 'issues.copyKey', since: '1.1.0' },
    'issue.copyLink': { to: 'issues.copyLink', since: '1.1.0' },
    'issues.refresh': { to: 'sync.refreshAll', since: '1.1.0' },
    'issue.refresh': { to: 'issues.refresh', since: '1.1.0' },
    'assistant.startConversation': {
      to: 'assistant.startChat',
      since: '1.1.0',
    },
    'issue.openConversation': { to: 'assistant.open', since: '1.1.0' },
    'issue.runSkill': { to: 'issues.runSkill', since: '1.1.0' },
    'issue.askAssistant': { to: 'issues.askAssistant', since: '1.1.0' },
    'assistant.showConversation': { to: 'assistant.open', since: '1.1.0' },
    'issue.openInAgent': { to: 'issues.openInAgent', since: '1.1.0' },
    'assistant.applyShownDraft': {
      to: 'assistant.applyReplyDraftSelected',
      since: '1.1.0',
    },
    'assistant.editShownDraft': {
      to: 'assistant.editReplyDraftSelected',
      since: '1.1.0',
    },
    'assistant.discardShownDraft': {
      to: 'assistant.discardReplyDraftSelected',
      since: '1.1.0',
    },
    'assistant.regenerateShown': {
      to: 'assistant.regenerateSelected',
      since: '1.1.0',
    },
    'assistant.stopShown': { to: 'assistant.stopSelected', since: '1.1.0' },
    'assistant.openConversation': { to: 'assistant.open', since: '1.1.0' },
    'assistant.newConversation': { to: 'assistant.new', since: '1.1.0' },
    'assistant.deleteConversation': {
      to: 'assistant.deleteChat',
      since: '1.1.0',
    },
    'assistant.toggleSidebar': { to: 'assistant.open', since: '1.1.0' },
    'assistant.minimise': { to: 'assistant.minimize', since: '1.1.0' },
    'assistant.openInMain': { to: 'assistant.open#swap', since: '1.1.0' },
    'assistant.moveToSidebar': { to: 'assistant.open#swap', since: '1.1.0' },
    'assistant.newSidebarChat': { to: 'assistant.new', since: '1.1.0' },
    'assistant.deleteSidebarChat': {
      to: 'assistant.deleteFloatChat',
      since: '1.1.0',
    },
    'issue.generateField': { to: 'issues.generateField', since: '1.1.0' },
    'issue.acceptSuggestion': { to: 'issues.acceptSuggestion', since: '1.1.0' },
    'issue.editSuggestion': { to: 'issues.editSuggestion', since: '1.1.0' },
    'issue.discardSuggestion': {
      to: 'issues.discardSuggestion',
      since: '1.1.0',
    },
    'issue.showSuggestion': { to: 'issues.showSuggestion', since: '1.1.0' },
    'issue.comment': { to: 'issues.comment', since: '1.1.0' },
    'issue.changeStatus': { to: 'issues.changeStatus', since: '1.1.0' },
    'issue.moveWithFields': { to: 'issues.moveWithFields', since: '1.1.0' },
    'issue.moveToColumn': { to: 'issues.moveToColumn', since: '1.1.0' },
    'issue.moveToNextColumn': {
      to: 'issues.moveToColumn#next',
      since: '1.1.0',
    },
    'issue.moveToPreviousColumn': {
      to: 'issues.moveToColumn#previous',
      since: '1.1.0',
    },
    'issues.moveToNextColumn': {
      to: 'issues.moveToColumn#next',
      since: '1.1.0',
    },
    'issues.moveToPreviousColumn': {
      to: 'issues.moveToColumn#previous',
      since: '1.1.0',
    },
    'issue.changeAssignee': { to: 'issues.changeAssignee', since: '1.1.0' },
    'playbook.plan': { to: 'playbooks.plan', since: '1.1.0' },
    'playbook.run': { to: 'playbooks.run', since: '1.1.0' },
    'playbook.open': { to: 'playbooks.open', since: '1.1.0' },
    'issue.copyBranchName': { to: 'issues.copyBranchName', since: '1.1.0' },
    'playbook.pick': { to: 'playbooks.pick', since: '1.1.0' },
    'issue.routes': { to: 'issues.routes', since: '1.1.0' },
    'issue.moveTo': { to: 'issues.move', since: '1.1.0' },
    'issues.moveTo': { to: 'issues.move', since: '1.1.0' },
    'issue.move': { to: 'issues.move', since: '1.1.0' },
    'issue.changeSprint': { to: 'issues.changeSprint', since: '1.1.0' },
    'issue.changeFixVersions': {
      to: 'issues.changeFixVersions',
      since: '1.1.0',
    },
    'issue.changeReporter': { to: 'issues.changeReporter', since: '1.1.0' },
    'issue.changePoints': { to: 'issues.changePoints', since: '1.1.0' },
    'issue.changeLabels': { to: 'issues.changeLabels', since: '1.1.0' },
    'issue.changeDueDate': { to: 'issues.changeDueDate', since: '1.1.0' },
    'issue.dueDateEarlier': { to: 'issues.dueDateEarlier', since: '1.1.0' },
    'issue.dueDateLater': { to: 'issues.dueDateLater', since: '1.1.0' },
    'issue.changeStartDate': { to: 'issues.changeStartDate', since: '1.1.0' },
    'issue.showFields': { to: 'issues.showFields', since: '1.1.0' },
    'issue.create': { to: 'issues.create', since: '1.1.0' },
    'comment.reply': { to: 'comments.reply', since: '1.1.0' },
    'comment.attachFile': { to: 'comments.attachFile', since: '1.1.0' },
    'comment.edit': { to: 'comments.edit', since: '1.1.0' },
    'comment.delete': { to: 'comments.delete', since: '1.1.0' },
    'issue.rename': { to: 'issues.rename', since: '1.1.0' },
    'issue.editDescription': { to: 'issues.editDescription', since: '1.1.0' },
    'issue.editField': { to: 'issues.editField', since: '1.1.0' },
    'issue.changePriority': { to: 'issues.changePriority', since: '1.1.0' },
    'issue.changeEpic': { to: 'issues.changeEpic', since: '1.1.0' },
    'issue.addRelation': { to: 'issues.addRelation', since: '1.1.0' },
    'issue.addBlocker': { to: 'issues.addBlocker', since: '1.1.0' },
    'issue.attachFile': { to: 'issues.attachFile', since: '1.1.0' },
    'issue.removeAttachment': { to: 'issues.deleteAttachment', since: '1.1.0' },
    'issue.removeRelation': { to: 'issues.removeRelation', since: '1.1.0' },
    'issue.linkMention': { to: 'issues.linkMention', since: '1.1.0' },
    'issue.linkMentions': { to: 'issues.linkMentions', since: '1.1.0' },
    'worklog.log': { to: 'worklogs.log', since: '1.1.0' },
    'worklog.edit': { to: 'worklogs.edit', since: '1.1.0' },
    'worklog.delete': { to: 'worklogs.delete', since: '1.1.0' },
    'worklog.move': { to: 'worklogs.move', since: '1.1.0' },
    'worklog.resize': { to: 'worklogs.resize', since: '1.1.0' },
    'timer.start': { to: 'timers.start', since: '1.1.0' },
    'timer.switch': { to: 'timers.switch', since: '1.1.0' },
    'timer.stop': { to: 'timers.stop', since: '1.1.0' },
    'timer.stopAll': { to: 'timers.stopAll', since: '1.1.0' },
    'timer.adjust': { to: 'timers.adjust', since: '1.1.0' },
    'timer.discard': { to: 'timers.discard', since: '1.1.0' },
    'timer.addTime': { to: 'timers.addTime', since: '1.1.0' },
    'timer.show': { to: 'timers.show', since: '1.1.0' },
    'timer.hide': { to: 'timers.hide', since: '1.1.0' },
    'timer.add': { to: 'timers.add', since: '1.1.0' },
    'issue.assignToMe': { to: 'issues.assignToMe', since: '1.1.0' },
    'issue.publishDraft': { to: 'issues.publishDraft', since: '1.1.0' },
    'issue.publishDraftAndOpen': {
      to: 'issues.publishDraftAndOpen',
      since: '1.1.0',
    },
    'issue.discardDraft': { to: 'issues.discardDraft', since: '1.1.0' },
    'issue.publishDrafts': { to: 'issues.publishDrafts', since: '1.1.0' },
    'issue.discardDrafts': { to: 'issues.discardDrafts', since: '1.1.0' },
    'issue.assignMany': { to: 'issues.assignMany', since: '1.1.0' },
    'issue.setFieldMany': { to: 'issues.setFieldMany', since: '1.1.0' },
    'issue.editListMany': { to: 'issues.editListMany', since: '1.1.0' },
    'issue.moveMany': { to: 'issues.moveMany', since: '1.1.0' },
    'issue.unassign': { to: 'issues.unassign', since: '1.1.0' },
    'week.setDisplay': { to: 'timesheet.setDisplay', since: '1.1.0' },
    'issue.openInTab': { to: 'issues.openInTab', since: '1.1.0' },
    'view.toggleInspector': { to: 'view.toggleSidePanel', since: '1.1.0' },
    'decisions.edit': { to: 'decisions.change', since: '1.1.0' },
    'decisions.remove': { to: 'decisions.delete', since: '1.1.0' },
    'decisions.openEditor': { to: 'decisions.edit', since: '1.1.0' },
    'issue.runOnShown': { to: 'issues.runOnSelected', since: '1.1.0' },
    'view.showInspector': { to: 'view.showSidePanel', since: '1.1.0' },
    'inbox.done': { to: 'inbox.doneSelected', since: '1.1.0' },
    'inbox.dismiss': { to: 'inbox.dismissSelected', since: '1.1.0' },
    'inbox.snooze': { to: 'inbox.snoozeSelected', since: '1.1.0' },
    'inbox.snoozeWith': { to: 'inbox.snoozeSelectedUntil', since: '1.1.0' },
    'inbox.toggleRead': { to: 'inbox.toggleReadSelected', since: '1.1.0' },
    'inbox.toggleReadOf': { to: 'inbox.toggleRead', since: '1.1.0' },
    'epic.choosePeople': { to: 'epics.choosePeople', since: '1.1.0' },
    'epic.onlyMine': { to: 'epics.onlyMine', since: '1.1.0' },
    'epic.clearPeople': { to: 'epics.clearPeople', since: '1.1.0' },
    'epic.togglePerson': { to: 'epics.togglePerson', since: '1.1.0' },
    'issue.toggleThreadOrder': {
      to: 'issues.toggleThreadOrder',
      since: '1.1.0',
    },
    'issue.toggleOwnWorklogs': {
      to: 'issues.toggleOwnWorklogs',
      since: '1.1.0',
    },
    'week.previous': { to: 'timesheet.previous', since: '1.1.0' },
    'week.next': { to: 'timesheet.next', since: '1.1.0' },
    'week.today': { to: 'timesheet.today', since: '1.1.0' },
    'week.showDay': { to: 'timesheet.showDay', since: '1.1.0' },
    'week.showWeek': { to: 'timesheet.showWeek', since: '1.1.0' },
    'week.showMonth': { to: 'timesheet.showMonth', since: '1.1.0' },
    'week.toggleDisplayOptions': { to: 'view.displayOptions', since: '1.1.0' },
    // Phase 3 of the product overhaul: one id for one thing.
    'issues.toggleDisplayOptions': {
      to: 'view.displayOptions',
      since: '1.1.0',
    },
    'inbox.toggleDisplayOptions': { to: 'view.displayOptions', since: '1.1.0' },
    'timesheet.toggleDisplayOptions': {
      to: 'view.displayOptions',
      since: '1.1.0',
    },
    'tabs.closeActive': { to: 'tabs.close', since: '1.1.0' },
    'spotlight.toggle': { to: 'app.showFinder', since: '1.1.0' },
    // "Draft" is three things, each named: the Assistant's is a reply draft.
    'assistant.applyDraft': { to: 'assistant.applyReplyDraft', since: '1.1.0' },
    'assistant.applyDraftSelected': {
      to: 'assistant.applyReplyDraftSelected',
      since: '1.1.0',
    },
    'assistant.editDraftSelected': {
      to: 'assistant.editReplyDraftSelected',
      since: '1.1.0',
    },
    'assistant.discardDraftSelected': {
      to: 'assistant.discardReplyDraftSelected',
      since: '1.1.0',
    },
    'tabs.reopenClosed': { to: 'tabs.reopen', since: '1.1.0' },
    'issues.addRelationToRow': { to: 'issues.addRelation', since: '1.1.0' },
    'issue.addRelationToRow': { to: 'issues.addRelation', since: '1.1.0' },
    'errors.retry': { to: 'errors.retryChange', since: '1.1.0' },
    'errors.discard': { to: 'errors.discardChange', since: '1.1.0' },
    'triage.acceptAllShown': { to: 'triage.acceptAll', since: '1.1.0' },
    'triage.acceptAllSelected': { to: 'triage.acceptAll', since: '1.1.0' },
    'timesheet.acceptDrafts': {
      to: 'timesheet.acceptDraftsSelected',
      since: '1.1.0',
    },
    'timesheet.discardDrafts': {
      to: 'timesheet.discardDraftsSelected',
      since: '1.1.0',
    },
    'timesheet.pinDrafts': {
      to: 'timesheet.pinDraftsSelected',
      since: '1.1.0',
    },
    'timesheet.unpinDrafts': {
      to: 'timesheet.unpinDraftsSelected',
      since: '1.1.0',
    },
    'release.moveToNext': { to: 'releases.moveToNext', since: '1.1.0' },
    'release.addIssues': { to: 'releases.add', since: '1.1.0' },
    'release.reopen': { to: 'releases.reopen', since: '1.1.0' },
    'release.copyNotes': { to: 'releases.copyNotes', since: '1.1.0' },
    'release.editNote': { to: 'releases.setNote', since: '1.1.0' },
    'release.open': { to: 'releases.open', since: '1.1.0' },
    'release.moveSelectedToNext': {
      to: 'releases.moveToNextSelected',
      since: '1.1.0',
    },
    'release.addSelected': { to: 'releases.addSelected', since: '1.1.0' },
    'release.reopenSelected': { to: 'releases.reopenSelected', since: '1.1.0' },
    'release.copyShownNotes': {
      to: 'releases.copyNotesSelected',
      since: '1.1.0',
    },
  },
  tool: {
    // MCP tools' names before Nov 2026: a saved list of tools switched off.
    search: { to: 'search_all', since: '1.1.0' },
    jql_search: { to: 'search_jira', since: '1.1.0' },
    release_readiness: { to: 'get_release_readiness', since: '1.1.0' },
    triage_suggestions: { to: 'get_triage_suggestions', since: '1.1.0' },
    add_link: { to: 'add_web_link', since: '1.1.0' },
    remove_link: { to: 'remove_web_link', since: '1.1.0' },
    changes_propose: { to: 'propose_changes', since: '1.1.0' },
    get_comments: { to: 'get_issue_comments', since: '1.1.0' },
    inbox_mark_read: { to: 'mark_read', since: '1.1.0' },
    inbox_mark_unread: { to: 'mark_unread', since: '1.1.0' },
    inbox_done: { to: 'mark_done', since: '1.1.0' },
    inbox_dismiss: { to: 'mark_not_mine', since: '1.1.0' },
    inbox_snooze: { to: 'snooze', since: '1.1.0' },
    inbox_wake: { to: 'bring_back', since: '1.1.0' },
    log_work: { to: 'add_worklog', since: '1.1.0' },
    handover: { to: 'get_handover', since: '1.1.0' },
    rules_list: { to: 'list_rules', since: '1.1.0' },
    rules_get: { to: 'get_rule', since: '1.1.0' },
    rules_export: { to: 'export_rules', since: '1.1.0' },
    rules_history: { to: 'get_rule_history', since: '1.1.0' },
    rules_run: { to: 'preview_rules', since: '1.1.0' },
    rules_find_status: { to: 'find_status', since: '1.1.0' },
    rules_draft: { to: 'draft_rule', since: '1.1.0' },
    rules_check: { to: 'check_rule', since: '1.1.0' },
    rules_save: { to: 'save_rule', since: '1.1.0' },
    rules_delete: { to: 'delete_rules', since: '1.1.0' },
    rules_toggle: { to: 'set_rules_enabled', since: '1.1.0' },
    rules_reorder: { to: 'reorder_rules', since: '1.1.0' },
    rules_import: { to: 'import_rules', since: '1.1.0' },
    rules_resort: { to: 'apply_rules', since: '1.1.0' },
    tabs_list: { to: 'list_tabs', since: '1.1.0' },
    tabs_open: { to: 'open_tabs', since: '1.1.0' },
    tabs_close: { to: 'close_tabs', since: '1.1.0' },
    tabs_pin: { to: 'pin_tabs', since: '1.1.0' },
    skills_list: { to: 'list_skills', since: '1.1.0' },
    skills_save: { to: 'save_skill', since: '1.1.0' },
    skills_delete: { to: 'delete_skills', since: '1.1.0' },
    chats_list: { to: 'list_chats', since: '1.1.0' },
    chats_get: { to: 'get_chat', since: '1.1.0' },
    chats_delete: { to: 'delete_chats', since: '1.1.0' },
    decisions_list: { to: 'list_decisions', since: '1.1.0' },
    decisions_add: { to: 'add_decision', since: '1.1.0' },
    timers_list: { to: 'list_timers', since: '1.1.0' },
    timer_start: { to: 'start_timer', since: '1.1.0' },
    timer_stop: { to: 'stop_timer', since: '1.1.0' },
    playbooks_list: { to: 'list_playbooks', since: '1.1.0' },
    playbook_plan: { to: 'plan_playbook', since: '1.1.0' },
    settings_get: { to: 'get_settings', since: '1.1.0' },
  },
  settingsSection: {
    // Sections that are gone, and where their rows went: `settings.open`
    // with an old id (a link saved before) opens the new one.
    advanced: { to: 'appearance', since: '1.1.0' },
    flow: { to: 'general', since: '1.1.0' },
    assistant: { to: 'access', since: '1.1.0' },
    integrations: { to: 'access', since: '1.1.0' },
    // `plugins` went into Access in 1.0.4 and is a section again (its folder).
  },
  settingsRow: {
    // Rows that moved: `settings.open { row }` with an old id lights the
    // row where it went.
    'general.spotlightShortcut': {
      to: 'keyboard.spotlightShortcut',
      since: '1.1.0',
    },
    'general.weekStartsOn': { to: 'schedule.weekStartsOn', since: '1.1.0' },
    'general.timeFormat': { to: 'schedule.timeFormat', since: '1.1.0' },
    'general.workingHours': { to: 'schedule.workingHours', since: '1.1.0' },
    'general.breakMinutes': { to: 'schedule.breakMinutes', since: '1.1.0' },
    'general.workingDays': { to: 'schedule.workingDays', since: '1.1.0' },
    'general.daysOff': { to: 'schedule.daysOff', since: '1.1.0' },
    'general.calendarFeed': { to: 'schedule.calendarFeed', since: '1.1.0' },
    'general.calendarFeedStatus': {
      to: 'schedule.calendarFeed',
      since: '1.1.0',
    },
    'advanced.windowFrame': { to: 'appearance.windowFrame', since: '1.1.0' },
    'assistant.useCode': { to: 'repositories.useCode', since: '1.1.0' },
    'assistant.access': { to: 'access.level', since: '1.1.0' },
    'assistant.askBeforeWrite': {
      to: 'access.askBeforeChanges',
      since: '1.1.0',
    },
    'integrations.mcpMode': { to: 'access.mcpServer', since: '1.1.0' },
    'integrations.mcpStatus': { to: 'access.mcpServer', since: '1.1.0' },
    'integrations.mcpAskBeforeWrite': {
      to: 'access.askBeforeChanges',
      since: '1.1.0',
    },
    'integrations.mcpAllowJql': { to: 'access.allowJql', since: '1.1.0' },
    'integrations.mcpPort': { to: 'access.mcpPort', since: '1.1.0' },
    'access.agentDefault': { to: 'model.agentDefault', since: '1.1.0' },
    'access.claudeCodeIn': { to: 'model.claudeCodeIn', since: '1.1.0' },
    'integrations.mcpClients': { to: 'access.list', since: '1.1.0' },
    'integrations.agentDefault': { to: 'model.agentDefault', since: '1.1.0' },
    'integrations.claudeCodeIn': { to: 'model.claudeCodeIn', since: '1.1.0' },
    'plugins.list': { to: 'plugins.installed', since: '1.1.0' },
    'model.status': { to: 'model.provider', since: '1.1.0' },
    'access.sites': { to: 'sites.list', since: '1.1.0' },
  },
  page: {
    // Open to's pages as saved before they moved: the Rules page was Flow,
    // Inbox and the Timesheet were `needs-me` and `week`.
    flow: { to: 'rules', since: '1.1.0' },
    'needs-me': { to: 'inbox', since: '1.1.0' },
    week: { to: 'timesheet', since: '1.1.0' },
  },
  preference: {
    // Settings › Access's, renamed with it.
    mcpAllowJql: { to: 'allowJiraSearch', since: '1.1.0' },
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
  { kind: 'command', from: /Recipe/g, to: 'Skill', since: '1.1.0' },
  { kind: 'command', from: /recipe/g, to: 'skill', since: '1.1.0' },
  // The skills_ tools were recipes_.
  { kind: 'tool', from: /^recipes_/, to: 'skills_', since: '1.1.0' },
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
