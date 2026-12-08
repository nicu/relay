// Skills: reusable jobs for the Assistant (docs/plans/assistant-v2.md ›
// Skills). Stored in the app's database (table `skills`), never in
// repositories. Shared by main (storage, runs, import/export) and the
// renderer (the Skills page, skill buttons, the rule editor's picker).

import { listed } from './format';
import { plainMarkdown } from './markdown';
import type { AssistantScope } from './pages';
import {
  isRichFieldId,
  type RichFieldId,
  type RichTextField,
} from './rich-fields';

/**
 * What a skill gives the model besides its prompt. `text`: the text it
 * runs on (a selection in an issue), when given.
 */
export type SkillRead = 'issue' | 'comments' | 'fields' | 'code' | 'text';

/** Where a skill's result goes. */
export type SkillTarget =
  /** A draft to post as a comment on the issue. */
  | { kind: 'comment' }
  /** A draft to save as the issue's description. */
  | { kind: 'description' }
  /** A draft to save into a rich-text field (Testing instructions…). */
  | { kind: 'field'; fieldId: RichFieldId; fieldName: string }
  /**
   * A rich-text field found on the issue by its name, any case (the
   * defaults' Testing instructions): fields are per site, so a shipped
   * skill can't know the id. Resolved when the answer is written
   * (`resolveTarget`); a comment draft when the issue has no such field.
   */
  | { kind: 'namedField'; fieldName: string }
  /** Only a message in the conversation; nothing to post. */
  | { kind: 'note' }
  /**
   * A change set for review in its dialog (docs/plans/change-sets.md): the
   * answer is JSON operations, checked and kept until the user applies them.
   */
  | { kind: 'changeSet' };

/** Where a draft goes: a skill's target with its field settled. */
export type DraftTarget = Exclude<
  SkillTarget,
  { kind: 'namedField' } | { kind: 'changeSet' }
>;

/** The field a name points to on an issue's fields, any case; none: null. */
export function fieldNamed(
  fields: readonly RichTextField[],
  name: string,
): RichTextField | null {
  const wanted = name.trim().toLowerCase();
  return (
    fields.find((field) => field.name.trim().toLowerCase() === wanted) ?? null
  );
}

/**
 * A skill's target for one issue: a named field becomes that field on the
 * issue (`fields`: its rich-text fields), else a comment draft.
 */
export function resolveTarget(
  target: SkillTarget,
  fields: readonly RichTextField[],
): DraftTarget {
  // A change set is no draft: it goes to its review as proposals.
  if (target.kind === 'changeSet') return { kind: 'note' };
  if (target.kind !== 'namedField') return target;
  const field = fieldNamed(fields, target.fieldName);
  return field
    ? { kind: 'field', fieldId: field.id, fieldName: field.name }
    : { kind: 'comment' };
}

/** One issue, or general (a scope: epic, My work, sprint, JQL…). */
export type SkillScope = 'issue' | 'general';

export interface Skill {
  /** Made by the caller (`skill-…`); a built-in keeps its own id. */
  id: string;
  name: string;
  /** An `Icon` primitive name (`SKILL_ICONS`). */
  icon: string;
  /** What the model is asked to do: Markdown, the skill's instructions. */
  prompt: string;
  reads: SkillRead[];
  target: SkillTarget;
  scope: SkillScope;
  /**
   * It only makes sense with code (What's left in code?): marked `needs
   * code` in Edit quick actions…, and hidden while no repository is linked.
   */
  needsCode?: boolean;
  /** Set on skills Relay ships: which default it is, for Restore defaults. */
  builtIn?: string;
  /**
   * Toolsets its turn starts with besides its subject's (`shared/toolsets`):
   * Reproduce's browser tools.
   */
  toolsets?: string[];
  /**
   * It runs beside the chat (Reproduce): its own run in its own chat, so a
   * chat's turns don't wait for it, its result one message there.
   */
  beside?: boolean;
  /** Epoch ms of the last change. */
  updatedAt: number;
}

/** The file Export writes and Import reads (like rules' `RulesFile`). */
export interface SkillsFile {
  app: 'relay';
  kind: 'skills';
  version: 1;
  exportedAt: string;
  skills: Skill[];
}

/** One skill of an import file, against the current list. */
export interface SkillsImportEntry {
  skill: Skill;
  /**
   * `unchanged`: the same content is already here (shown, not tickable);
   * `replaces`: same id, other content; `new`.
   */
  state: 'new' | 'replaces' | 'unchanged';
}

export interface SkillsImportPreview {
  fileName: string;
  entries: SkillsImportEntry[];
}

/** Icons a skill can carry: `Icon` primitive names. The first is the default. */
export const SKILL_ICONS = [
  'sparkle',
  'check',
  'release',
  'file',
  'comment',
  'pencil',
  'list',
  'branch',
  'commit',
  'star',
  'calendar',
  'flow',
] as const;

export const READ_LABELS: Record<SkillRead, string> = {
  issue: 'The issue',
  comments: 'Comments',
  fields: 'Rich-text fields',
  code: 'Code',
  text: 'Selected text',
};

export const SKILL_READS: SkillRead[] = [
  'issue',
  'comments',
  'fields',
  'code',
  'text',
];

export const SCOPE_LABELS: Record<SkillScope, string> = {
  issue: 'One issue',
  general: 'General',
};

/** Where a skill's result goes, in a few words: "a comment draft". */
export function targetLabel(target: SkillTarget): string {
  switch (target.kind) {
    case 'comment':
      return 'Comment draft';
    case 'description':
      return 'Description';
    case 'field':
      return target.fieldName || target.fieldId;
    case 'namedField':
      return target.fieldName;
    case 'note':
      return 'Note in the conversation';
    case 'changeSet':
      return 'Changes to review';
  }
}

/** The button that applies a draft: where it goes. */
export function applyLabel(target: SkillTarget): string {
  switch (target.kind) {
    case 'comment':
      return 'Post as comment';
    case 'description':
      return 'Save as description';
    case 'field':
      return `Save to ${target.fieldName}`;
    default:
      return '';
  }
}

/** What became of an applied draft. */
export function appliedLabel(target: SkillTarget): string {
  switch (target.kind) {
    case 'comment':
      return 'Posted as a comment';
    case 'description':
      return 'Saved as the description';
    case 'field':
      return `Saved to ${target.fieldName}`;
    default:
      return '';
  }
}

export const newSkillId = () => `skill-${crypto.randomUUID()}`;

/** A new skill as the editor starts it. */
export function blankSkill(now = Date.now()): Skill {
  return {
    id: newSkillId(),
    name: 'New skill',
    icon: SKILL_ICONS[0],
    prompt: '',
    // Everything an issue can offer: the form doesn't choose (what's
    // missing, code without a repository or no selection, is left out).
    reads: [...SKILL_READS],
    target: { kind: 'comment' },
    scope: 'issue',
    updatedAt: now,
  };
}

/** The skills an issue offers (buttons, menus, ⌘K, quick starts), in list order. */
export const issueSkills = (skills: readonly Skill[]) =>
  skills.filter((skill) => skill.scope === 'issue');

/**
 * What a skill does, without its id, default marker or time: two skills
 * with the same content are the same skill (an import's `unchanged`).
 */
export function skillContent(skill: Skill): string {
  return JSON.stringify({
    name: skill.name,
    icon: skill.icon,
    prompt: skill.prompt,
    reads: [...skill.reads].sort(),
    target: skill.target,
    scope: skill.scope,
    needsCode: skill.needsCode === true,
  });
}

// ── Normalising untrusted input (stored JSON, imported files, IPC) ──────

type Loose = Record<string, unknown>;

const isObject = (value: unknown): value is Loose =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const str = (value: unknown, fallback = '') =>
  typeof value === 'string' ? value : fallback;

function target(value: unknown): SkillTarget {
  if (!isObject(value)) return { kind: 'comment' };
  switch (value.kind) {
    case 'description':
    case 'note':
    case 'changeSet':
      return { kind: value.kind };
    case 'field':
      return isRichFieldId(value.fieldId)
        ? {
            kind: 'field',
            fieldId: value.fieldId,
            fieldName: str(value.fieldName, value.fieldId),
          }
        : { kind: 'comment' };
    case 'namedField': {
      const fieldName = str(value.fieldName).trim().slice(0, NAME_MAX);
      return fieldName
        ? { kind: 'namedField', fieldName }
        : { kind: 'comment' };
    }
    default:
      return { kind: 'comment' };
  }
}

/** Longest skill name kept. */
const NAME_MAX = 120;
/** Longest prompt kept: it goes to the model on every run. */
const PROMPT_MAX = 50_000;
/** Most skills one imported file may hold. */
const FILE_MAX = 200;
const SKILL_ID = /^[\w-]{1,100}$/;

/** A skill from untrusted input; null when its id is missing or malformed. Unknown parts are dropped, long ones cut. */
export function normalizeSkill(value: unknown): Skill | null {
  if (!isObject(value)) return null;
  const id = str(value.id).trim();
  if (!SKILL_ID.test(id)) return null;
  const reads = Array.isArray(value.reads)
    ? SKILL_READS.filter((read) => (value.reads as unknown[]).includes(read))
    : ['issue' as const];
  const icon = str(value.icon);
  const builtIn = str(value.builtIn) || undefined;
  return {
    id,
    name: str(value.name).trim().slice(0, NAME_MAX) || 'Untitled skill',
    icon: (SKILL_ICONS as readonly string[]).includes(icon)
      ? icon
      : SKILL_ICONS[0],
    prompt: str(value.prompt).slice(0, PROMPT_MAX),
    reads,
    target: target(value.target),
    scope: value.scope === 'general' ? 'general' : 'issue',
    ...(value.needsCode === true ? { needsCode: true } : {}),
    ...(builtIn ? { builtIn } : {}),
    ...(Array.isArray(value.toolsets)
      ? {
          toolsets: value.toolsets
            .filter((id): id is string => typeof id === 'string')
            .slice(0, 10),
        }
      : {}),
    ...(value.beside === true ? { beside: true } : {}),
    updatedAt:
      typeof value.updatedAt === 'number' && Number.isFinite(value.updatedAt)
        ? value.updatedAt
        : 0,
  };
}

export function toSkillsFile(skills: Skill[], now = new Date()): SkillsFile {
  return {
    app: 'relay',
    kind: 'skills',
    version: 1,
    exportedAt: now.toISOString(),
    skills,
  };
}

/** The skills in an imported file; throws with a readable reason when it isn't one. */
export function parseSkillsFile(text: string): Skill[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('The file is not valid JSON.');
  }
  // A file exported while skills were recipes lists them as `recipes`.
  const listed = isObject(parsed) ? (parsed.skills ?? parsed.recipes) : null;
  const skills = Array.isArray(parsed)
    ? parsed
    : Array.isArray(listed)
      ? listed
      : null;
  if (!skills) throw new Error('The file has no skills in it.');
  if (skills.length > FILE_MAX)
    throw new Error(`The file has more than ${FILE_MAX} skills.`);
  return skills
    .map(normalizeSkill)
    .filter((skill): skill is Skill => skill !== null);
}

// ── Defaults ─────────────────────────────────────────────────────────────

const TEST_INSTRUCTIONS = `You write test instructions for a QA tester who cannot read code.

You get a Jira issue and the code change made for it. Use the tools to read more code only when the change is unclear (at most a few files). Then write the instructions.

Rules:
- Describe only what the change really does. Never invent screens, fields, buttons or behaviour that the issue or the code does not show. If something is unclear, say so under "Open questions".
- Use the words a user sees (screen names, button labels, messages), not function, class or file names.
- Be short and concrete. One action per step.

Answer in Markdown with exactly these sections, in this order:

## What changed
One to three sentences, in user terms.

## Preconditions
A bullet list: accounts, data, settings or feature flags needed before starting.

## Steps
A numbered list. After each step that shows a result, add a line "Expected: …".

## Edge cases
A bullet list of unusual inputs or states to try, each with its expected result.

## Regressions to check
A bullet list of nearby features the change could break.

## Open questions
A bullet list, or "None".`;

const RELEASE_NOTES = `You write a release note for the people who use the product, not for developers.

You get a Jira issue and the code change made for it. Use the tools to read more code only when the change is unclear.

Rules:
- Describe only what the change really does for a user. Never invent features, screens or behaviour that the issue or the code does not show.
- Use the words a user sees (screen names, button labels, messages), not function, class or file names.
- Leave out internal work (refactoring, tests, build changes) unless a user notices it.

Answer in Markdown:

**One-line title in plain words**

Two to four sentences: what is new or fixed, who it is for, and how to use it. Add a short bullet list only when there are several separate changes. If the change has nothing a user would notice, say so in one sentence.`;

const DESCRIPTION_FROM_CODE = `You write a Jira issue description from the code change made for it, for teammates who did not write the code.

You get the issue as it is now and its code change. Use the tools to read more code only when the change is unclear.

Rules:
- Describe only what the code really does. Never invent behaviour the code does not show; say what is unclear under "Open questions".
- Keep what the current description already says that is still true.
- Be short and concrete.

Answer in Markdown with exactly these sections, in this order:

## Summary
One to three sentences: the problem and what the change does about it.

## Changes
A bullet list of what changed, in user terms first, then notable technical points.

## How to try it
A short numbered list.

## Open questions
A bullet list, or "None".`;

const WHATS_LEFT_IN_CODE = `You tell a developer what is still left to do in the code for a Jira issue.

You get the issue and its code change (branch, commits, diff). Read more code with the tools only where it helps.

Answer in a few short sentences, then a bullet list if there are several things: open TODOs and FIXMEs in the changed files, parts of the issue the change does not cover yet, missing tests, and whether the branch is merged or has an open pull request. Name files and functions. If nothing is left, say so in one sentence. Never invent work the issue and the code don't show.`;

const WHAT_CHANGED_SINCE_LAST_TEST = `You tell a QA tester what changed in an issue since it was last moved to testing.

You get the issue, its comments and activity, and its code change. Find when it last went into a testing status, then what happened after: new commits, edited fields, comments.

Answer in user terms (screens, buttons, messages), never function or file names:
- A first line: "Since you last moved it to <status> (<day>):".
- A bullet list of what changed.
- One line on which of the testing instructions' steps to run again.
If nothing changed, say so in one sentence.`;

const REPRODUCE = `You reproduce a bug from its Jira issue in the user's browser, and leave what you found for the user to review.

1. Read the issue, its comments and fields: what's wrong, where, and the steps given. Say in a line what you'll try.
2. Find the tab to work in (browser_tabs) or open the page the issue names (browser_open). Only pages on sites the user turned on in Relay's extension can be reached; if none is, say so and stop.
3. Start recording the network and console (browser_record_start), and a video (browser_video_start).
4. Walk the steps: the page's own tools when it has them, else read it (browser_snapshot) and act on it by ref (browser_click, browser_type, browser_press_key, browser_scroll, browser_hover). Take a screenshot (browser_screenshot) where the bug shows, or where it should have. Hand a sign-in, a payment or a captcha to the user (browser_wait_for_user).
5. Stop the recording and the video (browser_record_stop, browser_video_stop).
6. Propose one change set (propose_changes, source "Reproduce", on this issue):
   - a comment: whether it reproduced (Reproduced / Didn't reproduce / Couldn't try), the steps you took, numbered, what you saw against what was expected, the page's URL, and the failed requests and console errors that matter;
   - an attachCapture op for each capture worth keeping (the screenshot, the recording, the video), with a label saying what it shows;
   - a status move (setField status) only if the issue or its comments ask for one after reproducing.
7. Answer in a few lines: reproduced or not, and that the change set waits in the review.

Rules:
- Never pay, submit a real order, delete data or send messages to people: hand those to the user.
- Report only what you saw; never guess a cause you didn't see in the page, the network or the console.
- Don't post anything yourself: everything goes through the change set.`;

const STEPS_TO_REPRODUCE = `You write steps to reproduce for a Jira issue, for a tester who cannot read code.

Use the issue, its comments and, when it helps, the code. Answer with a short numbered list: one action per step, then the expected and the actual result. Say what is unclear instead of guessing.`;

const EDGE_CASES = `You list the edge cases a tester should try for a Jira issue.

Use the issue, its comments and its code change. Answer with a bullet list: each an unusual input or state and its expected result, the most likely to break first. At most ten. Never invent behaviour the issue or the code doesn't show.`;

const SUMMARY = `You summarise a Jira issue for someone who hasn't followed it.

Use the issue, its fields, its comments and activity. Answer in plain language, in three to five sentences: what it is about, where it stands, who has it, and what happens next. No technical detail unless it matters to a decision.`;

const RELEASE_NOTE_PLAIN = `You write a release note in plain language for the people who use the product.

Use the issue and its change. One short title, then two or three sentences: what is new or fixed and who it helps. No technical words. If a user wouldn't notice the change, say so in one sentence.`;

const WHATS_BLOCKING = `You explain what is blocking a Jira issue.

Use the issue, its links, comments and activity. Answer in a few sentences: what it waits on (another issue, a person, a decision, a review), since when, and who could unblock it. If nothing blocks it, say so and what the next step is.`;

const READY_TO_SHIP = `You judge whether a Jira issue is ready to ship.

Use its status, fields (testing instructions, release instructions), comments, links and, quietly, its code (merged or not). Answer with "Yes", "Not yet" or "Unclear" first, then a short bullet list of what is done and what is missing.`;

const WEEKLY_SUMMARY = `You summarise the user's week in Jira.

Use the data tools to find what moved this week in their issues and epics: status changes, new comments, issues done, new issues. Group by epic, newest first. Answer in short bullet lists under each epic, then one line with what needs attention next week.`;

/** The retired Standup notes skill's prompt, to know an unchanged copy. */
const STANDUP_NOTES = `You write the user's standup notes.

Use the data tools: what they worked on since the last working day (status changes, comments, worklogs), what they have in progress today, and anything blocked. Answer in three short sections: Yesterday, Today, Blockers. Name issues by key.`;

const WHATS_BLOCKED = `You list the user's issues that are waiting on someone else.

Use the data tools: issues in a blocked or review status, issues linked as blocked by another, and issues waiting on a reply. Oldest first. For each: the key, the title, who or what it waits on, and since when.`;

const TIMESHEET_GAPS = `You find gaps in the user's timesheet.

Use the worklog and activity tools for the current week: days with less than 6 hours logged, and the issues the user touched those days (status changes, comments, commits) that could take the time. Answer per day: the hours logged, then the issues to log on.`;

const WHY_IS_THIS_HERE = `You explain why an item is in the user's Inbox.

Use the issue, its recent activity and the change that brought it to the Inbox. Answer in two or three sentences: what happened, who did it, and whether the user needs to do anything.`;

const DRAFT_A_REPLY = `You draft a short reply for the user to post as a comment on a Jira issue.

Use the issue and its latest comments. Answer the most recent question or point addressed to the user, in their voice: friendly, short, concrete. Write only the comment.`;

const WAS_IT_SHIPPED = `You find out whether the work on a Jira issue was shipped.

Use the issue (status, fix versions, comments) and its code: a merged branch or pull request, commits on the main branch. Answer "Yes", "No" or "Unclear" first, then two or three sentences with what shows it.`;

const EXTRACT_TICKETS = `You find the work a text asks for that has no ticket yet.

Propose a createIssue for each separate piece of work the text asks for: a short title in the words of the text, and the type (Bug for something broken, else Task). Leave out what an issue listed below already covers: comment on that issue instead if the text adds something new to it. At most five.`;

const POSSIBLE_BUGS = `You find bugs reported in a text: something that is broken, fails, crashes or behaves wrongly.

For each bug: if an issue listed below is about it, propose a comment on that issue with what the text adds (who saw it, when, how). Otherwise propose a createIssue of type Bug with a title saying what is broken, and the steps or details from the text as its description. Never report a wish or a question as a bug.`;

const DECISIONS = `You find decisions and changes of plan in a text: something agreed, moved, dropped, delayed or renamed.

For each decision: propose an addDecision on the issue it was made on, saying in one sentence what was decided (it is kept in the epic's decision record, so someone can later see why things are as they are). Then, on the issues listed below it affects, the field changes it implies (a due date, a fix version, a status). Only what the text decides, never what it only discusses or proposes.`;

const ALL: SkillRead[] = ['issue', 'comments', 'fields', 'code'];

/** What change-set skills read: the issue and the text they run on. */
const FROM_TEXT: SkillRead[] = ['issue', 'comments', 'text'];

/** A default as shipped: its id is its `builtIn` name. */
const shipped = (
  id: string,
  skill: Omit<Skill, 'id' | 'builtIn' | 'updatedAt'>,
): Skill => ({ id, builtIn: id, ...skill, updatedAt: 0 });

/**
 * Defaults Relay no longer ships, as last shipped: a stored copy still like
 * this goes; one the user changed stays as their own skill. Standup notes
 * are built in now (docs/plans/standup.md).
 */
export const RETIRED_SKILLS: Skill[] = [
  shipped('standup-notes', {
    name: 'Standup notes',
    icon: 'list',
    prompt: STANDUP_NOTES,
    reads: ['issue', 'comments', 'code'],
    target: { kind: 'note' },
    scope: 'general',
  }),
];

/**
 * A stored skill once a default is retired: gone when unchanged (null), the
 * user's own when changed (no `builtIn`), else as it is.
 */
export function withoutRetired(skill: Skill): Skill | null {
  const retired = RETIRED_SKILLS.find((r) => r.builtIn === skill.builtIn);
  if (!retired) return skill;
  if (skillContent(retired) === skillContent(skill)) return null;
  const { builtIn: _retired, ...own } = skill;
  return own;
}

/**
 * The defaults Relay ships, seeded on first open. A default's id is its
 * `builtIn` name, so Restore defaults finds it again. The default quick
 * actions of each place (`DEFAULT_QUICK_ACTIONS`) name them by id.
 */
export const DEFAULT_SKILLS: Skill[] = [
  shipped('description-from-code', {
    name: 'Description from code',
    icon: 'file',
    prompt: DESCRIPTION_FROM_CODE,
    reads: ['issue', 'code'],
    target: { kind: 'description' },
    scope: 'issue',
    needsCode: true,
  }),
  shipped('release-notes', {
    name: 'Release notes',
    icon: 'release',
    prompt: RELEASE_NOTES,
    reads: ALL,
    target: { kind: 'comment' },
    scope: 'issue',
  }),
  // Was "Test instructions", a comment draft: now a suggestion in the
  // issue's Testing instructions tab when it has one.
  shipped('test-instructions', {
    name: 'Testing instructions',
    icon: 'check',
    prompt: TEST_INSTRUCTIONS,
    reads: ALL,
    target: { kind: 'namedField', fieldName: 'Testing instructions' },
    scope: 'issue',
  }),
  shipped('whats-left-in-code', {
    name: 'What’s left in code?',
    icon: 'branch',
    prompt: WHATS_LEFT_IN_CODE,
    reads: ['issue', 'comments', 'code'],
    target: { kind: 'note' },
    scope: 'issue',
    needsCode: true,
  }),
  shipped('what-changed-since-last-test', {
    name: 'What changed since last test?',
    icon: 'commit',
    prompt: WHAT_CHANGED_SINCE_LAST_TEST,
    reads: ALL,
    target: { kind: 'note' },
    scope: 'issue',
  }),
  shipped('steps-to-reproduce', {
    name: 'Steps to reproduce',
    icon: 'list',
    prompt: STEPS_TO_REPRODUCE,
    reads: ALL,
    target: { kind: 'note' },
    scope: 'issue',
  }),
  shipped('reproduce', {
    name: 'Reproduce',
    icon: 'flow',
    prompt: REPRODUCE,
    reads: ['issue', 'comments', 'fields'],
    target: { kind: 'note' },
    scope: 'issue',
    toolsets: ['browser', 'issue-changes'],
    beside: true,
  }),
  shipped('edge-cases', {
    name: 'Edge cases',
    icon: 'star',
    prompt: EDGE_CASES,
    reads: ALL,
    target: { kind: 'note' },
    scope: 'issue',
  }),
  shipped('summary', {
    name: 'Summary',
    icon: 'sparkle',
    prompt: SUMMARY,
    reads: ['issue', 'comments', 'fields'],
    target: { kind: 'note' },
    scope: 'issue',
  }),
  shipped('release-note-plain', {
    name: 'Release note, plain language',
    icon: 'release',
    prompt: RELEASE_NOTE_PLAIN,
    reads: ALL,
    target: { kind: 'comment' },
    scope: 'issue',
  }),
  shipped('whats-blocking', {
    name: 'What’s blocking it?',
    icon: 'flow',
    prompt: WHATS_BLOCKING,
    reads: ['issue', 'comments', 'fields'],
    target: { kind: 'note' },
    scope: 'issue',
  }),
  shipped('ready-to-ship', {
    name: 'Ready to ship?',
    icon: 'check',
    prompt: READY_TO_SHIP,
    reads: ALL,
    target: { kind: 'note' },
    scope: 'issue',
  }),
  shipped('why-is-this-here', {
    name: 'Why is this here?',
    icon: 'sparkle',
    prompt: WHY_IS_THIS_HERE,
    reads: ['issue', 'comments'],
    target: { kind: 'note' },
    scope: 'issue',
  }),
  shipped('draft-a-reply', {
    name: 'Draft a reply',
    icon: 'comment',
    prompt: DRAFT_A_REPLY,
    reads: ['issue', 'comments'],
    target: { kind: 'comment' },
    scope: 'issue',
  }),
  shipped('was-it-shipped', {
    name: 'Was it shipped?',
    icon: 'release',
    prompt: WAS_IT_SHIPPED,
    reads: ALL,
    target: { kind: 'note' },
    scope: 'issue',
  }),
  shipped('extract-tickets', {
    name: 'Extract tickets',
    icon: 'list',
    prompt: EXTRACT_TICKETS,
    reads: FROM_TEXT,
    target: { kind: 'changeSet' },
    scope: 'issue',
  }),
  shipped('possible-bugs', {
    name: 'Possible bugs',
    icon: 'star',
    prompt: POSSIBLE_BUGS,
    reads: FROM_TEXT,
    target: { kind: 'changeSet' },
    scope: 'issue',
  }),
  shipped('decisions', {
    name: 'Decisions and changes of plan',
    icon: 'flow',
    prompt: DECISIONS,
    reads: FROM_TEXT,
    target: { kind: 'changeSet' },
    scope: 'issue',
  }),
  shipped('weekly-summary', {
    name: 'Weekly summary',
    icon: 'calendar',
    prompt: WEEKLY_SUMMARY,
    reads: ['issue', 'comments'],
    target: { kind: 'note' },
    scope: 'general',
  }),
  shipped('whats-blocked', {
    name: 'What’s blocked?',
    icon: 'flow',
    prompt: WHATS_BLOCKED,
    reads: ['issue', 'comments'],
    target: { kind: 'note' },
    scope: 'general',
  }),
  shipped('timesheet-gaps', {
    name: 'Timesheet gaps',
    icon: 'calendar',
    prompt: TIMESHEET_GAPS,
    reads: ['issue'],
    target: { kind: 'note' },
    scope: 'general',
  }),
];

// ── Quick actions (Edit quick actions…, `quickActions.edit`) ─────────────

/** Where quick actions show: a skill's scope, plus Inbox's items (issues). */
export type QuickActionPlace = 'issue' | 'inbox' | 'general';

/**
 * Each place's default quick actions, in order (skill ids). An issue's
 * are the checklist's until the user changes it (Edit quick
 * actions…); Inbox's lead with why an item is there; the Assistant
 * page's new chat shows the general ones as starter cards.
 */
export const DEFAULT_QUICK_ACTIONS: Record<
  QuickActionPlace,
  readonly string[]
> = {
  issue: [
    'description-from-code',
    'test-instructions',
    'release-notes',
    'summary',
  ],
  inbox: ['why-is-this-here', 'summary', 'draft-a-reply', 'was-it-shipped'],
  general: ['weekly-summary', 'whats-blocked', 'timesheet-gaps'],
};

/**
 * Inbox's own words for a shared skill's pill (`Summarise` an item, where
 * an issue's pill reads `Summary`), while the skill keeps its shipped name.
 */
export const INBOX_PILL_LABELS: Readonly<
  Record<string, { shipped: string; label: string }>
> = {
  summary: { shipped: 'Summary', label: 'Summarise' },
};

/**
 * The skills a chat offers, by what it's about: its side panel's scope, or,
 * once asked, the issues it tags (a chat about an issue is stored with the
 * issue as a tag, not a scope), so `/` keeps the issue's skills after the
 * first question.
 */
export function skillsPlaceOf(
  scope: AssistantScope | null,
  tags: readonly string[] = [],
): QuickActionPlace {
  if (scope?.kind === 'inboxItem') return 'inbox';
  if (tags.length > 0) return 'issue';
  return !scope || scope.kind === 'rule' || scope.kind === 'project'
    ? 'general'
    : 'issue';
}

/** The new chat's skill cards: what each one does, in a line. */
const STARTER_DETAILS: Record<string, string> = {
  'description-from-code':
    'Drafts the description from the code changed for it.',
  'release-notes': 'Drafts a release note for the people who use it.',
  'test-instructions': 'Drafts step-by-step checks for QA.',
  'whats-left-in-code': 'What the branch still lacks against the issue.',
  'what-changed-since-last-test': 'Commits since it was last tested.',
  'steps-to-reproduce': 'Drafts the steps to reproduce the bug.',
  reproduce:
    'Walks the bug in your browser and leaves its steps and captures for review.',
  'edge-cases': 'Cases the change might miss.',
  summary: 'A short summary for someone new to it.',
  'release-note-plain': 'A one-line note in plain words.',
  'whats-blocking': 'What stands in its way, and who can unblock it.',
  'ready-to-ship': 'Whether it’s done, tested and merged.',
  'why-is-this-here': 'Why this reached your Inbox.',
  'draft-a-reply': 'Drafts a reply to the latest comment.',
  'was-it-shipped': 'Whether its change was released.',
  'extract-tickets': 'Tickets the text asks for, for review.',
  'possible-bugs': 'Bugs the text reports, for review.',
  decisions: 'Decisions and their field changes, for review.',
  'weekly-summary': 'What moved in my issues and epics, grouped by epic.',
  'whats-blocked': 'Issues waiting on someone else, oldest first.',
  'timesheet-gaps': 'Days under 6h with the issues you touched.',
};

/** A starter's line: its own, else its prompt's first sentence. */
export function starterDetail(id: string, prompt: string): string {
  const own = STARTER_DETAILS[id];
  if (own) return own;
  const flat = plainMarkdown(prompt);
  const sentence = /^.*?[.!?](\s|$)/.exec(flat)?.[0].trim() ?? flat;
  return sentence.length > 90 ? `${sentence.slice(0, 89)}…` : sentence;
}

/** Start clean's confirmation: "Test instructions, Release notes and …". */
export const startCleanText = () =>
  `${listed(DEFAULT_SKILLS.map((r) => r.name))} leave the list, edited or not. Your own skills stay. Restore defaults brings them back.`;

/** A quick action's pill label in `place`. */
export function quickActionLabel(place: QuickActionPlace, skill: Skill) {
  const own = place === 'inbox' ? INBOX_PILL_LABELS[skill.id] : undefined;
  return own && own.shipped === skill.name ? own.label : skill.name;
}

/** One row of the quick actions checklist (preference `quickActions`). */
export interface QuickActionPref {
  skillId: string;
  enabled: boolean;
}

/**
 * The checklist as Settings shows it: the stored rows (`stored`, null while
 * the defaults stand) in their order, then every other issue skill
 * unticked; ids no longer in `skills` are dropped.
 */
export function quickActionRows(
  stored: readonly QuickActionPref[] | null,
  skills: readonly Skill[],
): QuickActionPref[] {
  const ofIssue = issueSkills(skills);
  const known = new Set(ofIssue.map((skill) => skill.id));
  const rows = (
    stored ??
    DEFAULT_QUICK_ACTIONS.issue.map((skillId) => ({ skillId, enabled: true }))
  ).filter((row) => known.has(row.skillId));
  const listed = new Set(rows.map((row) => row.skillId));
  return [
    ...rows,
    ...ofIssue
      .filter((skill) => !listed.has(skill.id))
      .map((skill) => ({ skillId: skill.id, enabled: false })),
  ];
}

/**
 * The quick actions a place shows, from the skills of its scope: an
 * issue's are the ticked checklist rows; Inbox's and the general ones are
 * the defaults still there, else the first skills of that scope (custom
 * ones too). Without a linked repository, skills that need code are left
 * out.
 */
export function quickActionsFor(
  place: QuickActionPlace,
  stored: readonly QuickActionPref[] | null,
  skills: readonly Skill[],
  hasRepos: boolean,
): Skill[] {
  const scope = place === 'general' ? 'general' : 'issue';
  const usable = skills.filter(
    (skill) => skill.scope === scope && (hasRepos || !skill.needsCode),
  );
  const byId = new Map(usable.map((skill) => [skill.id, skill]));
  if (place === 'issue') {
    return quickActionRows(stored, skills)
      .filter((row) => row.enabled)
      .flatMap((row) => byId.get(row.skillId) ?? []);
  }
  const defaults = DEFAULT_QUICK_ACTIONS[place];
  const chosen = defaults.flatMap((id) => byId.get(id) ?? []);
  return chosen.length > 0 ? chosen : usable.slice(0, defaults.length);
}
