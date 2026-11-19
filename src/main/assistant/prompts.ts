// The Assistant's prompts. Written for small local models: a short system
// prompt, the facts up front, and plain rules. A skill's own prompt is the
// request of its turn (skills.md); this file adds the role, the context
// (the issues the chat tags, its scope) and the code found for the
// target issue's key.

import { isDraftIssueKey } from '../../shared/new-issue';
import type { ConversationScope } from '../../shared/conversations';
import type { DraftTarget, Skill } from '../../shared/skills';
import { ruleSentence } from '../../shared/rules/text';
import { summaryText } from '../../shared/rules/run';
import { trimText, type RuleContext } from './context';
import { when } from './lean';
import type { IssueContext } from './protocol';
import type { IssueCode } from './tools';

const DIFF_MAX = 12_000;
const FILES_MAX = 40;
const COMMITS_MAX = 15;

const RULES = `Rules:
- Say only what the issue, the code or the tools show. Never invent screens, fields, behaviour or facts; when something is unclear, say so.
- Never write a link or an image that the user, the issue or a tool didn't give you: no made-up URLs or domains.
- Use the tools only when you need more than you were given, a few calls at a time.
- A chat is about the issues the user tags (#PAY-12, or its key): those Relay holds are below, each in its own section. One that isn't there (not held, left out, or named in your answer's thread only) you read yourself before answering about it: get_issue for its fields, description, comments and links (jql_search \`key = PAY-12\` first when Relay doesn't hold it); for an epic, jql_search \`parent = PAY-12\` lists its issues. Don't assume an issue is one shown.
- Answer in Markdown. When asked for a text to post or save, answer with that text only, without a preamble or a closing remark.
- Write issue keys plain (PAY-12), not in bold or code. Cite a comment as its author and words (Ana Pop: the fix is on DEV), without quotation marks.`;

/**
 * The rule tools' steps (docs/rules.md › From the Assistant and MCP): every
 * conversation has them, code or not.
 */
const RULE_STEPS = `# Relay's rules
Relay's rules decide which Jira changes reach the user's Inbox, are hidden, or notify. Each rule has one When: "when something changes" (each new change from Jira), "while an issue is …" (an issue's state, checked after each sync), "each workday" (logged time), or "every … at …" (a summary of the matching issues at a set time). rules_draft builds the first kind; for the others, say the user can make them in Rules. When the user asks for a rule ("notify me when PAY-12 moves to ready to test dev", "hide comments from bots"):
1. Resolve every status they name with rules_find_status. When it is ambiguous (several unrelated matches, or none), ask which they mean and stop there.
2. rules_draft the rule from a short description; never write a rule's JSON yourself. Name the issues when the user names issues (a rule for specific issues); a general rule when they speak of every issue ("whenever anything of mine moves to …").
3. rules_check it and read its warnings. A duplicate, or extends: propose changing that rule instead of adding one. Covered: say which rule already does it, and propose only if the user still wants the difference. Never matches, or no effect: fix the rule first. Say any other warning in its words.
4. rules_propose it: a card under your answer where the user creates, edits or dismisses it. You can't save rules; nothing changes until they click.
rules_list and rules_get read the saved rules.`;

const ROLE = `You are the Assistant in Relay, a Jira app. You help the user with their Jira work: the issues they tag in the chat, shown below, and whatever else they ask about. Read more with the tools: they answer from what Relay holds, and some reach Jira.`;

const CODE_TOOLS = `Code tools read the linked repositories; every path starts with the repository's name (web/src/app.ts).`;

const DRAFT_ROLE = `The issue this is for is a draft, shown below: it is only in Relay, not in Jira, until the user publishes it, and has no code yet. When asked to fill or change it, do it with the tools, never only in words: set_fields for several fields in one call (set_field for one) — the title, description, labels, due date, priority, points, epic, sprint, start date, reporter, fix versions and rich-text fields (Testing instructions…), assign_issue for the assignee (find_people for someone's account id, or "me"), add_comment for a comment. On a draft they apply at once, need no approval and change nothing in Jira. Say what you set, briefly.`;

/** What a general conversation may change (Settings › Assistant › Changes). */
const READ_ONLY = `You can't change Jira; suggest changes in words (a rule as a card) and the user decides.`;
const READ_WRITE = `When the user asks, you may change Jira with the write tools (status, assignee, fields, comments, worklogs, Inbox). A change may wait for the user's approval in Relay's review (the sidebar's "N to review"): when a tool says so, tell them. Suggest rules as a card.`;

/** Issue drafts: local until published, so every conversation may make them. */
const ISSUE_DRAFTS = `When the user asks for issues to be made (from a conversation, a list, a comment), make them as drafts: create_issue_draft once per issue with its fields in that one call (\`fields\`, \`assignee\` or \`assignToMe\`), then set_fields (several fields at once, never one set_field per field), assign_issue and add_comment on its D- key (D-1, D-2: drafts can name each other by it) for anything else (priority, labels, points, sprint, reporter, testing instructions…). Where they go: see "Drafts here". Links between issues (blocks, relates to) can't be made yet: write them in the description ("Blocked by D-1") and say so. Drafts stay in Relay, in My work's Drafts, until the user publishes them; they need no approval and change nothing in Jira. Say which drafts you made, with their keys and titles.`;

/** Timesheets: drafts are local, so every conversation may make them. */
const TIMESHEET = `To fill the user's timesheet: generate_timesheet_drafts for the days (made from their activity: Jira changes, comments and the commits in every linked repository, so no repository needs choosing), then add_timesheet_drafts for time they name that no activity shows. get_activity lists that activity itself (what they did, when, on which issue): read it to explain a draft or what a day held. A working day holds its hours (working hours less the break, 8h by default), less what's logged and drafted: the draft tools' \`days\` say each day's target and the room left; never draft past it, and nothing on days not worked. Drafts stay in Relay until the user accepts them on the Timesheet; say how many you made and for which days.`;

/**
 * Pages in the user's browser (docs/plans/browser-bridge.md): the read tools
 * always, running a page's tool with Read & write.
 */
const browserText = (writes: boolean) =>
  `Browser tools reach pages open in the user's Chrome, on the sites they turned on in Relay's extension: browser_tabs lists those tabs with the tools each page exposes (WebMCP), browser_page_tools reads a page's tools now, browser_wait_for_tools waits for a page's next tools, browser_screenshot pictures a tab for the user, on its own, whatever tools the page has: what shows, the whole page (fullPage: true), or one element (selector, or text it shows); they see it under the tool call, you don't, so never describe or link it. A page's tools are only for acting on its site, never for screenshots. To look into a bug, browser_record_start records the tab's network and console, then browser_record_stop keeps them (a HAR and a console log the user sees under the tool call) and returns the failed requests, the slowest and the console errors: say what they show. To record a walkthrough or a bug as a video, browser_video_start, then act on the page, then browser_video_stop (the user sees the video under the tool call). ${
    writes
      ? "To do something on a site (book, fill a form, walk a flow), read the page's tools and run them one step at a time with browser_page_call: it acts on the site for real, and returns the next step's tools. browser_open opens a page (to start, or where no tool leads), browser_back goes back. A step you mustn't or can't do (paying, a 3-D Secure check, a captcha, signing in) goes to the user with browser_wait_for_user, saying exactly what to do; go on with the tools it returns."
      : "Running a page's tool needs Settings › Assistant › Changes set to Read & write: say so when asked to act on a site."
  } No tabs means no browser is connected, or no site is turned on in the extension.`;

/** The issues a chat tags, as the prompt gives them. */
export interface ChatTags {
  /** Those Relay holds, each its own section, oldest named first. */
  issues: IssueContext[];
  /** Tagged, but Relay doesn't hold them: the model reads them. */
  missing: string[];
  /** Tagged earlier, left out to keep the prompt short. */
  leftOut: string[];
  /** The issue a skill, a draft or the code is for, when there's one. */
  target: string | null;
}

export const NO_TAGS: ChatTags = {
  issues: [],
  missing: [],
  leftOut: [],
  target: null,
};

/**
 * The system prompt of every chat: the role, what it may change, the rules,
 * its scope (a rule chat's adds the rule and its runs: `rule`, null when
 * it's gone), then each tagged issue in its own section. `withCode` false:
 * no repository to read, so no code tools are offered.
 */
export function chatInstructions({
  scope,
  tags = NO_TAGS,
  withCode,
  writes = false,
  browser = false,
  rule,
}: {
  scope: ConversationScope | undefined;
  tags?: ChatTags;
  withCode: boolean;
  writes?: boolean;
  /** The browser tools are offered (docs/plans/browser-bridge.md). */
  browser?: boolean;
  rule?: RuleContext | null;
}) {
  const draft = tags.target !== null && isDraftIssueKey(tags.target);
  return [
    ROLE,
    writes ? READ_WRITE : READ_ONLY,
    TIMESHEET,
    ISSUE_DRAFTS,
    ...(withCode ? [CODE_TOOLS] : []),
    ...(browser ? [browserText(writes)] : []),
    RULES,
    RULE_STEPS,
    `# Scope\n${scopeText(scope)}`,
    ...(scope?.kind === 'rule'
      ? [RULE_CHAT, rule ? ruleSection(rule) : 'That rule no longer exists.']
      : []),
    ...(draft ? [DRAFT_ROLE] : []),
    ...tagSections(tags),
    `Today is ${new Date().toISOString().slice(0, 10)}.`,
  ].join('\n\n');
}

/**
 * A Built-in model's system prompt: the role, a few plain rules and the
 * scope, no more. A small model loses the request in Relay's whole prompt
 * (rules, timesheets, issue drafts, rule steps), and copies its example
 * names into answers; the issues and what Relay read go in the request,
 * just before what is asked (`builtinRequest`).
 */
export function builtinInstructions({
  scope,
  rule,
  tools,
  withCode = false,
  browser = false,
  writes = false,
}: {
  scope: ConversationScope | undefined;
  rule?: RuleContext | null;
  /** The turn may call Relay's read tools. */
  tools: boolean;
  /** It may read the linked repositories, with the code tools. */
  withCode?: boolean;
  /** The browser tools are offered (docs/plans/browser-bridge.md). */
  browser?: boolean;
  /** It may run a page's tool (Read & write). */
  writes?: boolean;
}) {
  return [
    `You are the Assistant in Relay, a Jira app. You help the user with their Jira work.`,
    `Rules:
- Use only what the message gives you${tools ? ' and what the tools return' : ''}. Never invent issues, people, statuses, files or numbers; when something isn't there, say so.
- Never say you searched, read or checked something you didn't: say only what your tool calls did.
- The issues the message shows are the ones asked about: answer about them, never ask which issue.
- Answer in Markdown. When asked for a text to post or save, write only that text, with no preamble.
- Write issue keys plain.
- Never write a link or an image that the message or a tool didn't give you.`,
    ...(tools
      ? [
          `Tools: get_issue reads an issue the message doesn't show; search_issues and list_issues find issues, and search with kinds ["related"] finds those about the same thing in other words; list_comments and list_epic_issues read more of one; get_activity and get_worklogs say what the user did. create_issue_draft makes an issue as a draft, once per issue with its fields (it goes in the epic or project the chat is about unless the user says otherwise); drafts stay in Relay until the user publishes them. Call a tool only when the answer needs it.`,
          ...(browser ? [browserText(writes)] : []),
          ...(withCode
            ? [
                `Code tools read the linked repositories (every path starts with the repository's name, web/src/app.ts): search for text (a regular expression), list_files, read_file, outline for a file's functions, git_log for recent commits (optionally of one path), git_show for one commit, git_diff for what a branch changed. To find where something is done, search first, then read_file the matches.`,
              ]
            : []),
        ]
      : []),
    `# Scope\n${scopeText(scope)}`,
    ...(scope?.kind === 'rule' && rule ? [ruleSection(rule)] : []),
    `Today is ${new Date().toISOString().slice(0, 10)}.`,
  ].join('\n\n');
}

/**
 * A Built-in turn's request: the tagged issues first, then what is asked,
 * last, where a small model weighs it most.
 */
export function builtinRequest(tags: ChatTags, request: string) {
  const sections = tagSections(tags);
  return sections.length
    ? `${sections.join('\n\n')}\n\n---\n\n${request}`
    : request;
}

/** The tags' sections: each issue, then what to read instead. */
function tagSections({ issues, missing, leftOut, target }: ChatTags) {
  const sections = issues.map((issue) =>
    issueSection(issue, issue.key === target && issues.length > 1),
  );
  if (missing.length > 0) {
    sections.push(
      `# Tagged, not in Relay\n${missing.join(', ')}: Relay doesn't hold ${missing.length === 1 ? 'it' : 'them'}. Read ${missing.length === 1 ? 'it' : 'each'} with get_issue (jql_search \`key = ${missing[0]}\` first) before answering about ${missing.length === 1 ? 'it' : 'them'}.`,
    );
  }
  if (leftOut.length > 0) {
    sections.push(
      `# Tagged earlier\n${leftOut.join(', ')}: left out here to keep this short. Read one with get_issue when the user asks about it.`,
    );
  }
  if (target && issues.length + missing.length > 1) {
    sections.push(
      `# This turn\nA skill, a draft or the code here is for ${target}.`,
    );
  }
  return sections;
}

/** A rule chat's steps: explain the rule, why it fired or didn't, change it. */
const RULE_CHAT = `# This rule
The user asks about one of their rules, shown below with the runs it matched in.
- Explain it from its sentence and JSON, in plain words: what it catches, when it runs, what it does.
- Why it fired or didn't: its When decides which runs look at it. "When something changes" runs on each new change from Jira; "while an issue is …" and "each workday" after each sync; "every … at …" at its days and time (trigger schedule, or catch-up when Relay was closed then). A disabled rule never runs. A rule above with Stop can take a change first. A run lists only the rules that matched, so a run without this rule means it didn't match; its conditions show what the engine saw when it did. rules_check this rule's JSON for what it would match now (its examples) and its warnings. Say only what these show; when they can't tell, say so.
- To change it: rules_get it by its id, change only what the user asked for in that JSON (keep its id), rules_check it, then rules_propose it. The card saves over this rule once the user accepts; nothing changes before.`;

/** The rule, as a sentence and as stored, and its recent runs. */
function ruleSection({ rule, position, count, runs, latest }: RuleContext) {
  const sentence = ruleSentence(rule)
    .map((token) => token.text)
    .join(' ');
  const lines = [
    `# Rule “${rule.name}” (id ${rule.id})`,
    `${rule.enabled ? 'On' : 'Off'}. Number ${position} of ${count} in the list (rules run in list order).`,
    sentence,
    '',
    '## As stored',
    '```json',
    JSON.stringify(rule),
    '```',
    '',
    '## Runs it matched in (newest first)',
  ];
  if (runs.length === 0) lines.push('None in the runs Relay keeps.');
  for (const run of runs) {
    for (const match of run.matches) {
      const actions = match.outcome.actions
        .map(
          (action) =>
            `${action.label}: ${action.status}${action.reason ? ` (${action.reason})` : ''}`,
        )
        .join('; ');
      const conditions = match.outcome.conditions
        .map((c) => `${c.label} ${c.ok ? '✓' : '✗'} (saw ${c.seen})`)
        .join('; ');
      lines.push(
        `- ${when(run.at)} · ${run.source}: ${match.title}${actions ? ` → ${actions}` : ''}${conditions ? `\n  ${conditions}` : ''}`,
      );
    }
  }
  lines.push('', '## Latest runs of all rules (newest first)');
  if (latest.length === 0) lines.push('None yet.');
  for (const run of latest) {
    lines.push(
      `- ${when(run.at)} · ${run.trigger} (${run.source})${run.dryRun ? ' · dry run' : ''}: ${summaryText(run.summary)}`,
    );
  }
  return lines.join('\n');
}

/** Where a skill's answer goes, in words for the model; null for none. */
function answerPlace(target: Skill['target'], issueKey: string | null) {
  const on = issueKey ? ` of ${issueKey}` : '';
  switch (target.kind) {
    case 'comment':
      return `Your answer becomes a comment${on ? ` on ${issueKey}` : ''} once the user approves it: write only the comment.`;
    case 'description':
      return `Your answer replaces the description${on} once the user approves it: write only the new description.`;
    case 'field':
    case 'namedField':
      return `Your answer is saved into the field “${target.fieldName}”${on} once the user approves it: write only its text.`;
    case 'changeSet':
      return 'Your answer becomes proposed changes the user reviews before anything is written: answer with the JSON asked for, nothing else.';
    default:
      return null;
  }
}

/** A skill's turn: its prompt, and where the answer goes. */
export function skillRequest(skill: Skill, issueKey: string | null) {
  const where = answerPlace(skill.target, issueKey);
  return where ? `${skill.prompt.trim()}\n\n${where}` : skill.prompt.trim();
}

/**
 * ✦ Generate for a field no skill writes: the words asked ("Write the
 * Testing instructions") and where the answer goes.
 */
export function fieldRequest(
  words: string,
  target: DraftTarget,
  issueKey: string | null,
) {
  const of = issueKey ? ` of ${issueKey}` : '';
  const where =
    target.kind === 'description'
      ? `Write the description${of}: what the issue is about and what done looks like, from what you were given and can read. Your answer replaces the description once the user approves it: write only the new description.`
      : target.kind === 'field'
        ? `Write the field “${target.fieldName}”${of}, from what you were given and can read. Your answer is saved into that field once the user approves it: write only its text.`
        : null;
  return where ?? words;
}

/** Sent on the last step, when the model is still reading. */
export const FINISH_NOW =
  'Stop reading. Write the answer now, in the format asked for, from what you have.';

export function scopeText(scope: ConversationScope | undefined) {
  const text = scopeWhat(scope);
  return scope && 'since' in scope && scope.since === 'week'
    ? `${text}\nOnly what was updated since the week began (JQL: updated >= startOfWeek()).`
    : text;
}

function scopeWhat(scope: ConversationScope | undefined) {
  switch (scope?.kind) {
    case 'project':
      return `The project ${scope.key}: its epics and issues. Find them with jql_search ("project = ${scope.key}"), the epics with ("project = ${scope.key} AND issuetype = Epic"); read one with get_issue.`;
    case 'myWork':
      return 'My work: the issues assigned to the user. List them with list_issues (view "assigned"); read one with get_issue.';
    case 'sprint':
      return scope.name
        ? `The sprint “${scope.name}”. Find its issues with jql_search (sprint = "${scope.name}").`
        : 'The open sprint of the user’s issues. Find them with jql_search ("sprint in openSprints() AND assignee = currentUser()").';
    case 'jql':
      return `The issues of this JQL query: ${scope.jql}\nRun it with jql_search.`;
    case 'rule':
      return 'One of the user’s rules (below), and the issues and changes it acts on. Find issues with search_issues or jql_search, and read one with get_issue.';
    default:
      return 'The issues the user tags, and whatever they ask about. Find issues with search_issues or jql_search, and read one with get_issue.';
  }
}

function issueSection(issue: IssueContext, isTarget = false) {
  const lines = [
    `# Issue ${issue.key}: ${issue.summary}${isTarget ? ' (this turn is for it)' : ''}`,
    `Type: ${issue.type}. Status: ${issue.status}.`,
  ];
  if (issue.parent) lines.push(`Part of: ${issue.parent}.`);
  if (issue.labels.length) lines.push(`Labels: ${issue.labels.join(', ')}.`);
  if (issue.components.length) {
    lines.push(`Components: ${issue.components.join(', ')}.`);
  }
  if (issue.description) lines.push('', '## Description', issue.description);
  for (const field of issue.fields) {
    lines.push('', `## ${field.name}`, field.text);
  }
  if (issue.comments.length) {
    lines.push('', '## Recent comments');
    for (const comment of issue.comments) {
      const day = new Date(comment.at).toISOString().slice(0, 10);
      lines.push(`- ${comment.author} (${day}): ${comment.body}`);
    }
  }
  if (issue.epic) {
    lines.push('', `## Epic ${issue.epic.key}: ${issue.epic.summary}`);
    if (issue.epic.description) lines.push(issue.epic.description);
  }
  return lines.join('\n');
}

/** What one repository holds for the issue's key. */
export interface RepoCode {
  /** The repository's name, which prefixes its paths. */
  name: string;
  code: IssueCode | null;
}

/**
 * The code section of the request: per repository, the branch, commits,
 * changed files and diff found for `key`; `note` says how the repositories
 * were chosen when Auto fell back.
 */
export function codeSection(
  key: string | null,
  repos: RepoCode[],
  note?: string,
) {
  const lines = ['# Code'];
  lines.push(`Repositories: ${repos.map((repo) => repo.name).join(', ')}.`);
  if (note) lines.push(note);
  if (!key) return lines.join('\n');
  const found = repos.filter(
    ({ code }) => code && (code.diff.trim() || code.files.length > 0),
  );
  if (found.length === 0) {
    lines.push(
      `No branch or commit mentions ${key}. When the question is about its code, find the code the issue is about with the tools (search for words from the summary) and say the change itself was not found; otherwise leave the code alone.`,
    );
    return lines.join('\n');
  }
  lines.push(
    'Paths in a diff are inside its repository: put the repository’s name before them for the tools.',
  );
  const diffMax = Math.floor(DIFF_MAX / found.length);
  for (const { name, code } of found) {
    if (!code) continue;
    lines.push('', `## ${name}`);
    if (code.branch) {
      lines.push(
        `Branch: ${code.branch}${code.base ? ` (from ${code.base})` : ''}.`,
      );
    }
    if (code.commits.length) {
      lines.push('', 'Commits:', ...code.commits.slice(0, COMMITS_MAX));
    }
    if (code.files.length) {
      const files = code.files.slice(0, FILES_MAX).map((f) => `${name}/${f}`);
      const more = code.files.length - files.length;
      lines.push(
        '',
        'Files changed:',
        ...files,
        ...(more > 0 ? [`… and ${more} more`] : []),
      );
    }
    if (code.diff.trim()) {
      lines.push('', '```diff', trimText(code.diff, diffMax), '```');
    }
  }
  return lines.join('\n');
}
