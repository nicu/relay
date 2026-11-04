// The Assistant's prompts. Written for small local models: a short system
// prompt, the facts up front, and plain rules. A recipe's own prompt is the
// request of its turn (recipes.md); this file adds the role, the context
// (an issue or a general conversation's scope) and the code found for the
// issue's key.

import { isDraftIssueKey } from '../../shared/new-issue';
import type { ConversationScope } from '../../shared/conversations';
import type { DraftTarget, Recipe } from '../../shared/recipes';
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
- Use the tools only when you need more than you were given, a few calls at a time.
- Each chat is about its own scope; another issue comes into it only when the user names it (#PAY-12, or its key). Before answering about one, read it: get_issue for its fields, description, comments and links (jql_search \`key = PAY-12\` first when Relay doesn't hold it); for an epic, jql_search \`parent = PAY-12\` lists its issues. Don't assume it's the issue shown.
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

const ISSUE_ROLE = `You are the Assistant in Relay, a Jira app. You help the user with one Jira issue, shown below, and the code written for it. Code tools read the linked repositories; every path starts with the repository's name (web/src/app.ts).`;

const ISSUE_ROLE_NO_CODE = `You are the Assistant in Relay, a Jira app. You help the user with one Jira issue, shown below. You have no access to its code: work from the issue, its fields, comments and epic.`;

const DRAFT_ROLE = `You are the Assistant in Relay, a Jira app. You help the user write one draft issue, shown below: it is only in Relay, not in Jira, until the user publishes it, and has no code yet. When asked to fill or change it, do it with the tools, never only in words: set_fields for several fields in one call (set_field for one) — the title, description, labels, due date, priority, points, epic, sprint, start date, reporter, fix versions and rich-text fields (Testing instructions…), assign_issue for the assignee (find_people for someone's account id, or "me"), add_comment for a comment. On a draft they apply at once, need no approval and change nothing in Jira. Say what you set, briefly.`;

const GENERAL_ROLE = `You are the Assistant in Relay, a Jira app. You help the user with their Jira work, described below. Read it with the tools: they answer from what Relay holds, and some reach Jira.`;

/** What a general conversation may change (Settings › Assistant › Changes). */
const READ_ONLY = `You can't change Jira; suggest changes in words (a rule as a card) and the user decides.`;
const READ_WRITE = `When the user asks, you may change Jira with the write tools (status, assignee, fields, comments, worklogs, Inbox). A change may wait for the user's approval in Inbox: when a tool says so, tell them. Suggest rules as a card.`;

/** Issue drafts: local until published, so every conversation may make them. */
const ISSUE_DRAFTS = `When the user asks for issues to be made (from a conversation, a list, a comment), make them as drafts: create_issue_draft once per issue with its fields in that one call (\`fields\`, \`assignee\` or \`assignToMe\`), then set_fields (several fields at once, never one set_field per field), assign_issue and add_comment on its D- key (D-1, D-2: drafts can name each other by it) for anything else (priority, labels, points, sprint, reporter, testing instructions…). Where they go: see "Drafts here". Links between issues (blocks, relates to) can't be made yet: write them in the description ("Blocked by D-1") and say so. Drafts stay in Relay, in My work's Drafts, until the user publishes them; they need no approval and change nothing in Jira. Say which drafts you made, with their keys and titles.`;

/** Timesheets: drafts are local, so every conversation may make them. */
const TIMESHEET = `To fill the user's timesheet: generate_timesheet_drafts for the days (made from their activity: Jira changes, comments and the commits in every linked repository, so no repository needs choosing), then add_timesheet_drafts for time they name that no activity shows. get_activity lists that activity itself (what they did, when, on which issue): read it to explain a draft or what a day held. A working day holds its hours (working hours less the break, 8h by default), less what's logged and drafted: the draft tools' \`days\` say each day's target and the room left; never draft past it, and nothing on days not worked. Drafts stay in Relay until the user accepts them on the Timesheet; say how many you made and for which days.`;

/**
 * The system prompt of an issue's conversation: role, rules, the issue.
 * `withCode` false: no repository is linked, so the answer comes from Jira
 * only and the role says so. A draft's (`D-…` (D-1, D-2)): help write it, with
 * the tools that fill its fields.
 */
export function issueInstructions(
  issue: IssueContext | null,
  key: string,
  withCode = true,
) {
  return [
    isDraftIssueKey(key)
      ? DRAFT_ROLE
      : withCode
        ? ISSUE_ROLE
        : ISSUE_ROLE_NO_CODE,
    ISSUE_DRAFTS,
    RULES,
    RULE_STEPS,
    issue
      ? issueSection(issue)
      : `# Issue ${key}\nRelay doesn't hold this issue's details right now.`,
  ].join('\n\n');
}

/**
 * The system prompt of a general conversation: role, rules, the scope. A
 * rule chat's (scope `rule`) adds the rule and its runs (`rule`, null when
 * it's gone).
 */
export function generalInstructions(
  scope: ConversationScope | undefined,
  withCode: boolean,
  writes = false,
  rule?: RuleContext | null,
) {
  return [
    GENERAL_ROLE,
    writes ? READ_WRITE : READ_ONLY,
    TIMESHEET,
    ISSUE_DRAFTS,
    ...(withCode
      ? [
          'Code tools read the linked repositories; every path starts with the repository’s name.',
        ]
      : []),
    RULES,
    RULE_STEPS,
    `# Scope\n${scopeText(scope)}`,
    ...(scope?.kind === 'rule'
      ? [RULE_CHAT, rule ? ruleSection(rule) : 'That rule no longer exists.']
      : []),
    `Today is ${new Date().toISOString().slice(0, 10)}.`,
  ].join('\n\n');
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

/** Where a recipe's answer goes, in words for the model; null for none. */
function answerPlace(target: Recipe['target'], issueKey: string | null) {
  const on = issueKey ? ` of ${issueKey}` : '';
  switch (target.kind) {
    case 'comment':
      return `Your answer becomes a comment${on ? ` on ${issueKey}` : ''} once the user approves it: write only the comment.`;
    case 'description':
      return `Your answer replaces the description${on} once the user approves it: write only the new description.`;
    case 'field':
    case 'namedField':
      return `Your answer is saved into the field “${target.fieldName}”${on} once the user approves it: write only its text.`;
    default:
      return null;
  }
}

/** A recipe's turn: its prompt, and where the answer goes. */
export function recipeRequest(recipe: Recipe, issueKey: string | null) {
  const where = answerPlace(recipe.target, issueKey);
  return where ? `${recipe.prompt.trim()}\n\n${where}` : recipe.prompt.trim();
}

/**
 * ✦ Generate for a field no recipe writes: the words asked ("Write the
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
    case 'issues':
      return `These issues: ${scope.keys.join(', ')}. Read each with get_issue.`;
    case 'epic':
      return `The epic ${scope.key} and its issues. Read the epic with get_issue, and its issues with jql_search ("parent = ${scope.key}").`;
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
      return 'Whatever the user asks about. Find issues with search_issues or jql_search, and read one with get_issue.';
  }
}

function issueSection(issue: IssueContext) {
  const lines = [
    `# Issue ${issue.key}: ${issue.summary}`,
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
