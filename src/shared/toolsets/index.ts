// Toolsets (docs/assistant.md › Toolsets): what the agent holds, one per
// part of the app. Each is its tools, what its data means (its slice of
// CONTEXT.md), and a few opinions on using it well. A tool belongs to
// exactly one; MCP's tool groups are these (shared/mcp.ts). A turn starts
// with the few its subject needs (`startingToolsets`) and the agent loads
// another by name (`load_toolset`); of the rest it holds only the list,
// one line each (`toolsetsMenu`). A toolset's text names no tool: a tool
// switched off or above the caller's level is never named.

import type { ConversationScope } from '../conversations';

export interface Toolset {
  id: string;
  /** Its name in Settings › Access › Choose tools… and in the agent's list. */
  title: string;
  /** What it's for, in one line: all the agent holds of it until it loads it. */
  line: string;
  /** What its data means: the words the app uses and how they behave. */
  about: string;
  /** How to use it well. */
  tips: readonly string[];
  /** Its MCP tools, in Settings' order. */
  tools: readonly string[];
  /** Tools only the Assistant has, loaded with this toolset (`propose_rule`). */
  assistantTools?: readonly string[];
}

export const TOOLSETS: readonly Toolset[] = [
  {
    id: 'issues',
    title: 'Issues',
    line: 'find and read issues, epics and people',
    about:
      'An issue is a Jira work item the user is involved in (assignee, reporter, watcher, or contributor: was assigned, moved it or logged time on it), stored here with its state. My work is the issues assigned to the user. Relay holds the involved issues; a Jira search reaches the rest while the user allows Jira searches.',
    tips: [
      'Read before you answer: one issue by its key, several with a search or a list; never guess a key.',
      'Search what Relay holds first; search Jira only for what it may not hold.',
    ],
    tools: [
      'list_issues',
      'search_issues',
      'search_all',
      'list_epic_issues',
      'search_jira',
      'get_issue',
      'get_mentions',
      'find_people',
      'get_triage_suggestions',
    ],
  },
  {
    id: 'releases',
    title: 'Releases',
    line: "a release's issues, what's open and whether it's ready",
    about:
      'A release is a fix version, by name across the projects it is in (4.2 and v4.2.0 are the same release). Readiness counts its open and done issues and the working days left.',
    tips: [
      'Name the release as Jira does; without one, the shipped, current and next ones are listed.',
    ],
    tools: ['get_release_readiness'],
  },
  {
    id: 'issue-changes',
    title: 'Issue changes',
    line: 'move, assign, set fields on and link issues',
    about:
      'A change applies in Relay at once and syncs to Jira in the background; with Ask before changes on, it waits for the user in the review first.',
    tips: [
      'Change only what was asked, on the issues named: nothing that widens it (asked to fix one issue’s labels, leave the epic alone).',
      'Read the issue first: a move takes a status its workflow allows, a field one of its choices.',
    ],
    tools: [
      'transition_issue',
      'assign_issue',
      'set_field',
      'set_fields',
      'link_issues',
      'unlink_issues',
      'add_web_link',
      'remove_web_link',
      'remove_attachment',
      'propose_changes',
    ],
  },
  {
    id: 'comments',
    title: 'Comments',
    line: "read an issue's comments; write, edit and delete them",
    about:
      'Comments are Jira’s, newest last. A comment written here syncs to Jira and is the user’s once posted.',
    tips: [
      'Read the latest comments before answering about what was said.',
      'Write a comment only when asked to post one; otherwise answer with the text.',
    ],
    tools: [
      'get_issue_comments',
      'list_comments',
      'add_comment',
      'edit_comment',
      'delete_comment',
    ],
  },
  {
    id: 'inbox',
    title: 'Inbox',
    line: "what rules sent to the user's Inbox, and marking it",
    about:
      'Inbox is what the user’s rules sent there from the involved issues, events and workdays. An item leaves only when the user clears it (Done, Not mine) or a rule does; it never expires.',
    tips: [
      'Mark items done or not mine only when the user asks; reading them changes nothing.',
    ],
    tools: [
      'get_inbox',
      'get_notifications',
      'mark_read',
      'mark_unread',
      'mark_done',
      'mark_not_mine',
      'snooze',
      'bring_back',
    ],
  },
  {
    id: 'worklogs',
    title: 'Worklogs',
    line: 'time logged on issues; logging, editing and deleting it',
    about:
      'A worklog is time logged on an issue in Jira, by day. Logging syncs to Jira.',
    tips: ['Log time only when asked, on the day and issue named.'],
    tools: ['get_worklogs', 'add_worklog', 'edit_worklog', 'delete_worklog'],
  },
  {
    id: 'timesheet',
    title: 'Timesheet',
    line: "the user's activity, standup, handover, timesheet drafts and days off",
    about:
      'Activity is what the user did, day by day. Timesheet drafts are suggested worklogs that stay in Relay until accepted.',
    tips: [
      'Draft time from activity; accept drafts only when the user says so.',
    ],
    tools: [
      'get_activity',
      'get_standup',
      'get_timesheet_drafts',
      'generate_timesheet_drafts',
      'add_timesheet_drafts',
      'accept_timesheet_drafts',
      'discard_timesheet_drafts',
      'get_handover',
      'set_days_off',
    ],
  },
  {
    id: 'draft-issues',
    title: 'Draft issues',
    line: 'new issues as drafts that stay in Relay until published',
    about:
      'A draft issue (D-1) stays in Relay until the user publishes it; its changes run at once, never asking.',
    tips: ['Make drafts for new work; publish only when asked.'],
    tools: [
      'create_issue_draft',
      'list_issue_drafts',
      'publish_issue_drafts',
      'discard_issue_drafts',
    ],
  },
  {
    id: 'rules',
    title: 'Rules',
    line: "the user's rules: read, preview, draft and check them",
    about:
      'Rules decide which events, issue states and workdays reach Inbox. A rule’s Stop means the rules below it don’t see that event; other events on the issue still go through every rule.',
    tips: [
      'Draft a rule and check it before proposing it; when one already does it, say so.',
    ],
    tools: [
      'list_rules',
      'get_rule',
      'export_rules',
      'get_rule_history',
      'preview_rules',
      'find_status',
      'draft_rule',
      'check_rule',
      'save_rule',
      'delete_rules',
      'set_rules_enabled',
      'reorder_rules',
      'import_rules',
      'apply_rules',
    ],
    assistantTools: ['propose_rule'],
  },
  {
    id: 'tabs',
    title: 'Tabs',
    line: "Relay's open tabs: list, open, close and pin them",
    about: 'Tabs are the pages open in Relay’s window.',
    tips: ['Open a tab when the user wants to see something, not to read it.'],
    tools: ['list_tabs', 'open_tabs', 'close_tabs', 'pin_tabs'],
  },
  {
    id: 'assistant',
    title: 'Assistant',
    line: "the user's skills and chats",
    about:
      'Skills are the user’s saved prompts; chats are the Assistant’s conversations.',
    tips: ['Change a skill or delete a chat only when asked.'],
    tools: [
      'list_skills',
      'save_skill',
      'delete_skills',
      'list_chats',
      'get_chat',
      'delete_chats',
    ],
  },
  {
    id: 'decisions',
    title: 'Decision record',
    line: "an epic's decisions: what was decided, and why",
    about:
      'The decision record is local: what was decided on an epic, by whom and why.',
    tips: ['Record a decision only when one was made, in its own words.'],
    tools: ['list_decisions', 'add_decision'],
  },
  {
    id: 'timers',
    title: 'Timers',
    line: 'timers running on issues: start and stop them',
    about:
      'A timer counts time on an issue in Relay; stopped, it becomes a timesheet draft.',
    tips: ['One timer runs at a time; starting one stops the other.'],
    tools: ['list_timers', 'start_timer', 'stop_timer'],
  },
  {
    id: 'playbooks',
    title: 'Playbooks',
    line: "the user's playbooks: plan a run and run one",
    about: 'A playbook is a list of steps the user runs on issues.',
    tips: ['Plan a run first; run one only when the user asks.'],
    tools: ['list_playbooks', 'plan_playbook', 'run_playbook'],
  },
  {
    id: 'browser',
    title: 'Browser',
    line: "pages open in the user's browser, and their own tools",
    about:
      'Pages in the user’s browser, signed in as the user. A page’s tool acts there for real.',
    tips: [
      'Read a page before acting on it; wait for the user when it asks for them (a sign-in, a payment).',
      'Prefer the page’s own tools when it has them; else act on its snapshot, by ref, and read it again after.',
      'A screenshot, recording or video can go on the issue as evidence, as files through the outbox.',
    ],
    tools: [
      'browser_tabs',
      'browser_page_tools',
      'browser_open',
      'browser_back',
      'browser_wait_for_user',
      'browser_page_call',
      'browser_snapshot',
      'browser_click',
      'browser_type',
      'browser_press_key',
      'browser_scroll',
      'browser_hover',
      'attach_capture',
      'browser_wait_for_tools',
      'browser_screenshot',
      'browser_record_start',
      'browser_record_stop',
      'browser_video_start',
      'browser_video_stop',
    ],
  },
  {
    id: 'app',
    title: 'App',
    line: "Relay's sync, errors, settings and approval requests",
    about:
      'Relay keeps a local copy and syncs it with Jira in the background; a write waiting for the user’s approval is a request.',
    tips: ['Refresh only what is stale; reads answer from the local copy.'],
    tools: [
      'get_sync_status',
      'get_errors',
      'refresh',
      'get_settings',
      'get_request',
    ],
  },
];

/** The toolset a tool belongs to (of `sets`, the app's by default); none for one outside every one (code tools). */
export const toolsetOf = (
  tool: string,
  sets: readonly Toolset[] = TOOLSETS,
): Toolset | undefined =>
  sets.find(
    (set) => set.tools.includes(tool) || set.assistantTools?.includes(tool),
  );

/** A toolset a tool brings along (a plugin's): its id, name, line and what its data means. */
export interface BroughtToolset {
  id: string;
  title: string;
  line: string;
  about: string;
}

/**
 * The app's toolsets, then those the turn's tools bring (each plugin is
 * one), each holding its tools.
 */
export function toolsetsWith(
  tools: readonly { name: string; toolset?: BroughtToolset }[],
): Toolset[] {
  const brought = new Map<string, Toolset>();
  for (const tool of tools) {
    if (!tool.toolset) continue;
    const set = brought.get(tool.toolset.id) ?? {
      ...tool.toolset,
      tips: [],
      tools: [],
    };
    brought.set(tool.toolset.id, {
      ...set,
      tools: [...set.tools, tool.name],
    });
  }
  return [...TOOLSETS, ...brought.values()];
}

export const toolsetById = (id: string): Toolset | undefined =>
  TOOLSETS.find((set) => set.id === id);

/** What a turn is about, for the toolsets it starts with. */
export interface TurnSubject {
  /** It tags issues (or runs on one). */
  issues: boolean;
  scope?: ConversationScope;
}

/**
 * The few toolsets a turn starts with, picked by its subject: every turn
 * finds issues and makes drafts; an issue reads its comments too; a
 * release its readiness; a rule the rules.
 */
export function startingToolsets(subject: TurnSubject): string[] {
  const ids = ['issues', 'draft-issues'];
  if (subject.issues) ids.push('comments');
  if (subject.scope?.kind === 'release') ids.push('releases');
  if (subject.scope?.kind === 'rule') ids.push('rules');
  return ids;
}

/** A toolset's own text: what its data means and how to use it, as the agent reads it. */
export function toolsetText(set: Toolset): string {
  return [
    `## ${set.title}`,
    set.about,
    ...set.tips.map((tip) => `- ${tip}`),
  ].join('\n');
}

/** The tool `load_toolset`, by name: the agent's way to the rest. */
export const LOAD_TOOLSET = 'load_toolset';

/**
 * The toolsets not loaded, one line each: all the agent holds of them.
 * None when every one is loaded.
 */
export function toolsetsMenu(sets: readonly Toolset[]): string | null {
  if (sets.length === 0) return null;
  return [
    `# More tools\nLoad one with ${LOAD_TOOLSET} when the task needs it, before you say it can't be done:`,
    ...sets.map((set) => `- ${set.id}: ${set.line}`),
  ].join('\n');
}
