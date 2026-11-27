// The Assistant's prompts. Written for small local models: a short system
// prompt, the facts up front, and plain rules. A skill's own prompt is the
// request of its turn (skills.md); this file adds the role, the context
// (the issues the chat tags, its scope) and the code found for the
// target issue's key.

import { toolsetsMenu, toolsetText, type Toolset } from '../../shared/toolsets';
import { EFFECT_LEVEL, TOOL_EFFECTS } from '../../shared/access';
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

/**
 * The names of the tools a turn offers the model (its data and rule tools;
 * the code tools go by `withCode`). Every prompt here is built from them and
 * names no tool the turn doesn't offer: `search_jira` only with Allow Jira
 * searches, the change tools only at Read & write, none ticked off.
 */
export type OfferedTools = ReadonlySet<string>;

/** No tools: a single-shot turn. */
export const NO_TOOLS: OfferedTools = new Set();

/** `a`, `a or b`, `a, b or c`. */
const either = (names: string[]) =>
  names.length <= 1
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} or ${names.at(-1)}`;

/** Whether any offered tool changes something (needs Read & write). */
const offersChanges = (tools: OfferedTools) =>
  [...tools].some((name) => {
    const effect = TOOL_EFFECTS[name];
    return effect !== undefined && EFFECT_LEVEL[effect] === 'read-write';
  });

const optional = (text: string | null) => (text ? [text] : []);

/** How to read an issue the prompt doesn't hold; '' when no tool can. */
function readIssueText(tools: OfferedTools, key: string) {
  const jql = tools.has('search_jira');
  const ways: string[] = [];
  if (tools.has('get_issue')) {
    ways.push(
      `get_issue for its fields, description, comments and links${jql ? ` (search_jira \`key = ${key}\` first when Relay doesn't hold it)` : ` (one Relay doesn't hold can't be read while Jira searches are off: say so)`}`,
    );
  }
  if (jql) {
    ways.push(`for an epic, search_jira \`parent = ${key}\` lists its issues`);
  } else if (tools.has('list_epic_issues')) {
    ways.push('for an epic, list_epic_issues lists its issues');
  }
  return ways.join('; ');
}

function rulesText(tools: OfferedTools) {
  const reading = readIssueText(tools, 'PAY-12');
  const other = reading
    ? `One that isn't there (not held, left out, or named in your answer's thread only) you read yourself before answering about it: ${reading}.`
    : "One that isn't there you can't read here: say so rather than guess.";
  return `Rules:
- Say only what the issue, the code or the tools show. Never invent screens, fields, behaviour or facts; when something is unclear, say so.
- Never write a link or an image that the user, the issue or a tool didn't give you: no made-up URLs or domains.
- Use the tools only when you need more than you were given, a few calls at a time.
- A chat is about the issues the user tags (#PAY-12, or its key): those Relay holds are below, each in its own section. ${other} Don't assume an issue is one shown.
- Answer in Markdown. When asked for a text to post or save, answer with that text only, without a preamble or a closing remark.
- Write issue keys plain (PAY-12), not in bold or code. Cite a comment as its author and words (Ana Pop: the fix is on DEV), without quotation marks.`;
}

const RULE_KINDS = `Relay's rules decide which Jira changes reach the user's Inbox, are hidden, or notify. Each rule has one When: "when something changes" (each new change from Jira), "while an issue is …" (an issue's state, checked after each sync), "each workday" (logged time), or "every … at …" (a summary of the matching issues at a set time).`;

/**
 * The rule tools' steps (docs/rules.md › From the Assistant and MCP), as
 * far as the turn offers them; null with none.
 */
function ruleStepsText(tools: OfferedTools) {
  const has = (name: string) => tools.has(name);
  const reads = ['list_rules', 'get_rule'].filter(has);
  const drafts = has('draft_rule') && has('propose_rule');
  if (!drafts && reads.length === 0) return null;
  const lines = ["# Relay's rules"];
  if (drafts) {
    const steps = [
      ...(has('find_status')
        ? [
            'Resolve every status they name with find_status. When it is ambiguous (several unrelated matches, or none), ask which they mean and stop there.',
          ]
        : []),
      'draft_rule the rule from a short description; never write a rule\'s JSON yourself. Name the issues when the user names issues (a rule for specific issues); a general rule when they speak of every issue ("whenever anything of mine moves to …").',
      ...(has('check_rule')
        ? [
            'check_rule it and read its warnings. A duplicate, or extends: propose changing that rule instead of adding one. Covered: say which rule already does it, and propose only if the user still wants the difference. Never matches, or no effect: fix the rule first. Say any other warning in its words.',
          ]
        : []),
      "propose_rule it: a card under your answer where the user creates, edits or dismisses it. You can't save rules; nothing changes until they click.",
    ];
    lines.push(
      `${RULE_KINDS} draft_rule builds the first kind; for the others, say the user can make them in Rules. When the user asks for a rule ("notify me when PAY-12 moves to ready to test dev", "hide comments from bots"):`,
      ...steps.map((step, i) => `${i + 1}. ${step}`),
    );
  } else {
    lines.push(
      `${RULE_KINDS} You can't draft rules here: when the user asks for one, say they can make it in Rules.`,
    );
  }
  if (reads.length) lines.push(`${reads.join(' and ')} read the saved rules.`);
  return lines.join('\n');
}

const ROLE = `You are the Assistant in Relay, a Jira app. You help the user with their Jira work: the issues they tag in the chat, shown below, and whatever else they ask about.`;

/** The one rule on reach: what was asked, no wider. */
export const NO_WIDENING =
  'Never widen what was asked without asking first: asked to fix one issue’s labels, leave the epic’s alone; asked about one issue, change no other.';

/** The toolsets a turn holds: those loaded, and the rest by name (shared/toolsets). */
export interface TurnToolsets {
  loaded: readonly Toolset[];
  more: readonly Toolset[];
}

/** What the loaded toolsets' data means and how to use them, then the rest, one line each. */
export function toolsetsSection(toolsets: TurnToolsets | undefined) {
  if (!toolsets) return [];
  const loaded = toolsets.loaded.map(toolsetText);
  const menu = toolsetsMenu(toolsets.more);
  return [
    ...(loaded.length
      ? [`# Your tools, by part of the app\n${loaded.join('\n\n')}`]
      : []),
    ...(menu ? [menu] : []),
  ];
}

/** What reading more is, by what the turn offers. */
const toolsText = (tools: OfferedTools) =>
  tools.size === 0
    ? 'You have no tools here: answer from what you were given.'
    : tools.has('search_jira')
      ? 'Read more with the tools: they answer from what Relay holds, and some reach Jira.'
      : 'Read more with the tools: they answer from what Relay holds (Jira searches are off: the user can allow them in Settings › Access).';

const CODE_TOOLS = `Code tools read the linked repositories; every path starts with the repository's name (web/src/app.ts).`;

/** The tools that fill in a draft issue, as offered. */
const DRAFT_FILLERS = [
  'set_fields',
  'set_field',
  'assign_issue',
  'add_comment',
];

function draftRoleText(tools: OfferedTools) {
  const head =
    'The issue this is for is a draft, shown below: it is only in Relay, not in Jira, until the user publishes it, and has no code yet.';
  if (!DRAFT_FILLERS.some((name) => tools.has(name))) {
    return `${head} You can't change it here (that needs the Assistant at Read & write, Settings › Access): when asked to fill or change it, say what you would set, and the user sets it.`;
  }
  const people = tools.has('find_people')
    ? 'find_people for someone\'s account id, or "me"'
    : '"me", or an account id';
  const ways = [
    ...(tools.has('set_fields')
      ? [
          `set_fields for several fields in one call${tools.has('set_field') ? ' (set_field for one)' : ''} — the title, description, labels, due date, priority, points, epic, sprint, start date, reporter, fix versions and rich-text fields (Testing instructions…)`,
        ]
      : tools.has('set_field')
        ? ['set_field for a field']
        : []),
    ...(tools.has('assign_issue')
      ? [`assign_issue for the assignee (${people})`]
      : []),
    ...(tools.has('add_comment') ? ['add_comment for a comment'] : []),
  ];
  return `${head} When asked to fill or change it, do it with the tools, never only in words: ${ways.join(', ')}. On a draft they apply at once, need no approval and change nothing in Jira. Say what you set, briefly.`;
}

/** What a general conversation may change (Settings › Access). */
function changesText(tools: OfferedTools) {
  const card = tools.has('propose_rule');
  return offersChanges(tools)
    ? `When the user asks, you may change Jira with the write tools (status, assignee, fields, comments, worklogs, Inbox). A change may wait for the user's approval in Relay's review (the sidebar's "N to review"): when a tool says so, tell them.${card ? ' Suggest rules as a card.' : ''}`
    : `You can't change Jira; suggest changes in words${card ? ' (a rule as a card)' : ''} and the user decides.`;
}

/** Issue drafts: local until published, so every conversation may make them. */
function issueDraftsText(tools: OfferedTools) {
  if (!tools.has('create_issue_draft')) return null;
  const more = DRAFT_FILLERS.filter((name) => tools.has(name));
  const then = more.length
    ? `, then ${either(more)} on its D- key (D-1, D-2: drafts can name each other by it) for anything else (priority, labels, points, sprint, reporter, testing instructions…)${tools.has('set_fields') ? ', several fields at once, never one set_field per field' : ''}`
    : '';
  return `When the user asks for issues to be made (from a conversation, a list, a comment), make them as drafts: create_issue_draft once per issue with its fields in that one call (\`fields\`, \`assignee\` or \`assignToMe\`)${then}. Where they go: see "Drafts here". Links between issues (blocks, relates to) can't be made yet: write them in the description ("Blocked by D-1") and say so. Drafts stay in Relay, in My work's Drafts, until the user publishes them; they need no approval and change nothing in Jira. Say which drafts you made, with their keys and titles.`;
}

/** Timesheets: drafts are local, so every conversation may make them. */
function timesheetText(tools: OfferedTools) {
  const generate = tools.has('generate_timesheet_drafts');
  const add = tools.has('add_timesheet_drafts');
  const activity = tools.has('get_activity')
    ? "get_activity lists the user's activity (what they did, when, on which issue): read it to explain a draft or what a day held."
    : '';
  if (!generate && !add) return activity || null;
  const steps = [
    ...(generate
      ? [
          'generate_timesheet_drafts for the days (made from their activity: Jira changes, comments and the commits in every linked repository, so no repository needs choosing)',
        ]
      : []),
    ...(add
      ? [
          `${generate ? 'then ' : ''}add_timesheet_drafts for time they name${generate ? ' that no activity shows' : ''}`,
        ]
      : []),
  ];
  return `To fill the user's timesheet: ${steps.join(', ')}.${activity ? ` ${activity}` : ''} A working day holds its hours (working hours less the break, 8h by default), less what's logged and drafted: the draft tools' \`days\` say each day's target and the room left; never draft past it, and nothing on days not worked. Drafts stay in Relay until the user accepts them on the Timesheet; say how many you made and for which days.`;
}

/**
 * Pages in the user's browser (docs/plans/browser-bridge.md), each tool as
 * offered: the read tools always, running a page's tool with Read & write.
 * Null without `browser_tabs`.
 */
function browserText(tools: OfferedTools) {
  if (!tools.has('browser_tabs')) return null;
  const has = (name: string) => tools.has(name);
  const parts = [
    "Browser tools reach pages open in the user's Chrome, on the sites they turned on in Relay's extension: browser_tabs lists those tabs with the tools each page exposes (WebMCP)",
    has('browser_page_tools')
      ? ", browser_page_tools reads a page's tools now"
      : '',
    has('browser_wait_for_tools')
      ? ", browser_wait_for_tools waits for a page's next tools"
      : '',
    '.',
  ];
  if (has('browser_screenshot')) {
    parts.push(
      " browser_screenshot pictures a tab, on its own, whatever tools the page has: what shows, the whole page (fullPage: true), or one element (selector, or text it shows). The user sees it under the tool call; when the picture comes with the result you see it too, so check the page with it; when the result says you can't, it brings the page as text instead, and you never describe what you weren't shown. Never link a picture or write one. A page's tools are only for acting on its site, never for screenshots.",
    );
  }
  if (has('browser_snapshot')) {
    const acts = [
      'browser_click',
      'browser_type',
      'browser_press_key',
      'browser_scroll',
      'browser_hover',
    ].filter(has);
    parts.push(
      ` browser_snapshot reads a page as an outline of what it shows, each element with a ref ([ref=12]).${
        acts.length
          ? ` ${acts.join(', ')} act on an element by its ref as the user would, and return the outline after; take a new snapshot when a ref is gone. Use a page's own tools when one does the step. The first act on a site may wait for the user's OK; after that, acts there run at once.`
          : ''
      }`,
    );
  }
  if (has('browser_record_start') && has('browser_record_stop')) {
    parts.push(
      " To look into a bug, browser_record_start records the tab's network and console, then browser_record_stop keeps them (a HAR and a console log the user sees under the tool call) and returns the failed requests, the slowest and the console errors: say what they show.",
    );
  }
  if (has('browser_video_start') && has('browser_video_stop')) {
    parts.push(
      ' To record a walkthrough or a bug as a video, browser_video_start, then act on the page, then browser_video_stop (the user sees the video under the tool call).',
    );
  }
  if (has('browser_page_call')) {
    const moves = [
      ...(has('browser_open')
        ? ['browser_open opens a page (to start, or where no tool leads)']
        : []),
      ...(has('browser_back') ? ['browser_back goes back'] : []),
    ];
    const user = has('browser_wait_for_user')
      ? " A step you mustn't or can't do (paying, a 3-D Secure check, a captcha, signing in) goes to the user with browser_wait_for_user, saying exactly what to do; go on with the tools it returns."
      : " A step you mustn't or can't do (paying, a 3-D Secure check, a captcha, signing in) is the user's: say exactly what to do, and stop.";
    parts.push(
      ` To do something on a site (book, fill a form, walk a flow), read the page's tools and run them one step at a time with browser_page_call: it acts on the site for real, and returns the next step's tools.${moves.length ? ` ${moves.join(', ')}.` : ''}${user}`,
    );
  } else {
    parts.push(
      " Running a page's tool needs the Assistant at Read & write (Settings › Access): say so when asked to act on a site.",
    );
  }
  parts.push(
    ' No tabs means no browser is connected, or no site is turned on in the extension.',
  );
  return parts.join('');
}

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
 * it's gone), then each tagged issue in its own section. Built from
 * `tools`, the turn's offered tools: what it may change, how to read more,
 * timesheets, drafts, the browser and the rule steps follow from them.
 * `withCode` false: no repository to read, so no code tools are offered.
 */
export function chatInstructions({
  scope,
  tags = NO_TAGS,
  withCode,
  tools,
  rule,
  toolsets,
}: {
  scope: ConversationScope | undefined;
  tags?: ChatTags;
  withCode: boolean;
  tools: OfferedTools;
  rule?: RuleContext | null;
  /** The toolsets it starts with, and the rest it may load. */
  toolsets?: TurnToolsets;
}) {
  const draft = tags.target !== null && isDraftIssueKey(tags.target);
  return [
    `${ROLE} ${toolsText(tools)}`,
    NO_WIDENING,
    changesText(tools),
    ...optional(timesheetText(tools)),
    ...optional(issueDraftsText(tools)),
    ...(withCode ? [CODE_TOOLS] : []),
    ...optional(browserText(tools)),
    rulesText(tools),
    ...optional(ruleStepsText(tools)),
    `# Scope\n${scopeText(scope, tools)}`,
    ...(scope?.kind === 'rule'
      ? [
          ruleChatText(tools),
          rule ? ruleSection(rule) : 'That rule no longer exists.',
        ]
      : []),
    ...(draft ? [draftRoleText(tools)] : []),
    ...tagSections(tags, tools),
    ...toolsetsSection(toolsets),
    `Today is ${new Date().toISOString().slice(0, 10)}.`,
  ].join('\n\n');
}

/** A Built-in model's tools, a sentence each for those it is offered. */
function builtinToolsText(tools: OfferedTools) {
  const has = (name: string) => tools.has(name);
  const finders = ['search_issues', 'list_issues'].filter(has);
  const more = ['list_comments', 'list_epic_issues'].filter(has);
  const did = ['get_activity', 'get_worklogs'].filter(has);
  const sentences = [
    ...(has('get_issue')
      ? ["get_issue reads an issue the message doesn't show."]
      : []),
    ...(finders.length ? [`${either(finders)} find issues.`] : []),
    ...(has('search')
      ? [
          'search with kinds ["related"] finds those about the same thing in other words.',
        ]
      : []),
    ...(more.length ? [`${either(more)} read more of one.`] : []),
    ...(did.length ? [`${either(did)} say what the user did.`] : []),
    ...(has('create_issue_draft')
      ? [
          'create_issue_draft makes an issue as a draft, once per issue with its fields (it goes in the epic or project the chat is about unless the user says otherwise); drafts stay in Relay until the user publishes them.',
        ]
      : []),
  ];
  return sentences.length
    ? `Tools: ${sentences.join(' ')} Call a tool only when the answer needs it.`
    : null;
}

/**
 * A Built-in model's system prompt: the role, a few plain rules and the
 * scope, no more. A small model loses the request in Relay's whole prompt
 * (rules, timesheets, issue drafts, rule steps), and copies its example
 * names into answers; the issues and what Relay read go in the request,
 * just before what is asked (`builtinRequest`). `tools`: those the model
 * is offered (none: it answers single-shot).
 */
export function builtinInstructions({
  scope,
  rule,
  tools,
  withCode = false,
  toolsets,
}: {
  scope: ConversationScope | undefined;
  rule?: RuleContext | null;
  tools: OfferedTools;
  /** The toolsets it starts with, and the rest it may load. */
  toolsets?: TurnToolsets;
  /** It calls tools and may read the linked repositories with the code tools. */
  withCode?: boolean;
}) {
  const calls = tools.size > 0 || withCode;
  return [
    `You are the Assistant in Relay, a Jira app. You help the user with their Jira work.`,
    `Rules:
- Use only what the message gives you${calls ? ' and what the tools return' : ''}. Never invent issues, people, statuses, files or numbers; when something isn't there, say so.
- Never say you searched, read or checked something you didn't: say only what your tool calls did.
- The issues the message shows are the ones asked about: answer about them, never ask which issue.
- Answer in Markdown. When asked for a text to post or save, write only that text, with no preamble.
- Write issue keys plain.
- Never write a link or an image that the message or a tool didn't give you.
- ${NO_WIDENING}`,
    ...optional(builtinToolsText(tools)),
    ...optional(browserText(tools)),
    ...(withCode
      ? [
          `Code tools read the linked repositories (every path starts with the repository's name, web/src/app.ts): search for text (a regular expression), list_files, read_file, outline for a file's functions, git_log for recent commits (optionally of one path), git_show for one commit, git_diff for what a branch changed. To find where something is done, search first, then read_file the matches.`,
        ]
      : []),
    `# Scope\n${scopeText(scope, tools)}`,
    ...(scope?.kind === 'rule' && rule ? [ruleSection(rule)] : []),
    ...(calls ? toolsetsSection(toolsets) : []),
    `Today is ${new Date().toISOString().slice(0, 10)}.`,
  ].join('\n\n');
}

/**
 * A Built-in turn's request: the tagged issues first, then what is asked,
 * last, where a small model weighs it most.
 */
export function builtinRequest(
  tags: ChatTags,
  request: string,
  tools: OfferedTools,
) {
  const sections = tagSections(tags, tools);
  return sections.length
    ? `${sections.join('\n\n')}\n\n---\n\n${request}`
    : request;
}

/** The tags' sections: each issue, then what to read instead. */
function tagSections(
  { issues, missing, leftOut, target }: ChatTags,
  tools: OfferedTools,
) {
  const sections = issues.map((issue) =>
    issueSection(issue, issue.key === target && issues.length > 1),
  );
  if (missing.length > 0) {
    const one = missing.length === 1;
    // get_issue reads what Relay holds; search_jira fetches the rest.
    const read =
      tools.has('get_issue') && tools.has('search_jira')
        ? `Read ${one ? 'it' : 'each'} with get_issue (search_jira \`key = ${missing[0]}\` first) before answering about ${one ? 'it' : 'them'}.`
        : `You can't read ${one ? 'it' : 'them'} here${tools.has('get_issue') ? ' while Jira searches are off' : ''}: say so rather than guess.`;
    sections.push(
      `# Tagged, not in Relay\n${missing.join(', ')}: Relay doesn't hold ${one ? 'it' : 'them'}. ${read}`,
    );
  }
  if (leftOut.length > 0) {
    sections.push(
      `# Tagged earlier\n${leftOut.join(', ')}: left out here to keep this short.${tools.has('get_issue') ? ' Read one with get_issue when the user asks about it.' : ''}`,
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
function ruleChatText(tools: OfferedTools) {
  const has = (name: string) => tools.has(name);
  const check = has('check_rule')
    ? " check_rule this rule's JSON for what it would match now (its examples) and its warnings."
    : '';
  const change = has('propose_rule')
    ? `- To change it: ${has('get_rule') ? 'get_rule it by its id, change' : 'change'} only what the user asked for in that JSON (keep its id)${has('check_rule') ? ', check_rule it' : ''}, then propose_rule it. The card saves over this rule once the user accepts; nothing changes before.`
    : '- To change it: say what to change; the user changes it in Rules.';
  return `# This rule
The user asks about one of their rules, shown below with the runs it matched in.
- Explain it from its sentence and JSON, in plain words: what it catches, when it runs, what it does.
- Why it fired or didn't: its When decides which runs look at it. "When something changes" runs on each new change from Jira; "while an issue is …" and "each workday" after each sync; "every … at …" at its days and time (trigger schedule, or catch-up when Relay was closed then). A disabled rule never runs. A rule above with Stop can take a change first. A run lists only the rules that matched, so a run without this rule means it didn't match; its conditions show what the engine saw when it did.${check} Say only what these show; when they can't tell, say so.
${change}`;
}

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

/**
 * What a chat's scope is, and how to find its issues with `tools` (an
 * outside app's prompt passes none: it may have them all).
 */
export function scopeText(
  scope: ConversationScope | undefined,
  tools?: OfferedTools,
) {
  const text = scopeWhat(scope, tools);
  return scope && 'since' in scope && scope.since === 'week'
    ? `${text}\nOnly what was updated since the week began (JQL: updated >= startOfWeek()).`
    : text;
}

const SEARCHES_OFF =
  'Jira searches are off (the user can allow them in Settings › Access)';

function scopeWhat(
  scope: ConversationScope | undefined,
  tools: OfferedTools | undefined,
) {
  const has = (name: string) => !tools || tools.has(name);
  const jql = has('search_jira');
  const search = has('search_issues');
  const readOne = has('get_issue') ? '; read one with get_issue' : '';
  switch (scope?.kind) {
    case 'project':
      return jql
        ? `The project ${scope.key}: its epics and issues. Find them with search_jira ("project = ${scope.key}"), the epics with ("project = ${scope.key} AND issuetype = Epic")${readOne}.`
        : search
          ? `The project ${scope.key}: its epics and issues. Find those Relay holds with search_issues ("project:${scope.key}"), the epics with ("project:${scope.key} type:epic")${readOne}.`
          : `The project ${scope.key}: its epics and issues.`;
    case 'myWork':
      return has('list_issues')
        ? `My work: the issues assigned to the user. List them with list_issues (view "assigned")${readOne}.`
        : 'My work: the issues assigned to the user.';
    case 'sprint': {
      const what = scope.name
        ? `The sprint “${scope.name}”.`
        : 'The open sprint of the user’s issues.';
      if (jql) {
        return scope.name
          ? `${what} Find its issues with search_jira (sprint = "${scope.name}").`
          : `${what} Find them with search_jira ("sprint in openSprints() AND assignee = currentUser()").`;
      }
      return `${what} ${SEARCHES_OFF}, so its issues can't be listed: work from the issues the user tags${has('list_issues') ? ', or list_issues (view "assigned") for theirs' : ''}.`;
    }
    case 'jql':
      return jql
        ? `The issues of this JQL query: ${scope.jql}\nRun it with search_jira.`
        : `The issues of this JQL query: ${scope.jql}\n${SEARCHES_OFF}, so it can't be run${search ? ': search_issues finds the matching issues Relay holds (it reads simple JQL too)' : ''}.`;
    case 'rule':
      return `One of the user’s rules (below), and the issues and changes it acts on.${finding(has)}`;
    case 'release':
      return has('get_release_readiness')
        ? `The release ${scope.name}, across the projects it's in: its issues, what's open and whether it's ready. Read it with get_release_readiness ({"release": "${scope.name}"})${readOne}.`
        : `The release ${scope.name}, across the projects it's in: its issues and whether it's ready.`;
    default:
      return `The issues the user tags, and whatever they ask about.${finding(has)}`;
  }
}

/** " Find issues with search_issues or search_jira, and read one with get_issue." */
function finding(has: (name: string) => boolean) {
  const finders = ['search_issues', 'search_jira'].filter(has);
  const read = has('get_issue');
  if (finders.length) {
    return ` Find issues with ${either(finders)}${read ? ', and read one with get_issue' : ''}.`;
  }
  return read ? ' Read an issue with get_issue.' : '';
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
