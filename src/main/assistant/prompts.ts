// The Assistant's prompts. Written for small local models: a short system
// prompt, the facts up front, and an exact output format.

import type { AssistantJob } from '../../shared/assistant';
import { trimText } from './context';
import type { IssueContext } from './protocol';
import type { IssueCode } from './tools';

const DIFF_MAX = 12_000;
const FILES_MAX = 40;
const COMMITS_MAX = 15;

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

const SYSTEM: Record<AssistantJob, string> = {
  testInstructions: TEST_INSTRUCTIONS,
};

/** The system prompt for `job`. */
export function systemPrompt(job: AssistantJob) {
  return SYSTEM[job];
}

/** The user prompt: the issue, then what the repository holds for it. */
export function issuePrompt(issue: IssueContext, code: IssueCode | null) {
  return [issueSection(issue), codeSection(issue.key, code)].join('\n\n');
}

/** Sent on the last step, when the model is still reading. */
export const FINISH_NOW =
  'Stop reading code. Write the answer now, in the format given, from what you have.';

function issueSection(issue: IssueContext) {
  const lines = [
    `# Issue ${issue.key}: ${issue.summary}`,
    `Type: ${issue.type}. Status: ${issue.status}.`,
  ];
  if (issue.parent) lines.push(`Part of: ${issue.parent}.`);
  if (issue.labels.length) lines.push(`Labels: ${issue.labels.join(', ')}.`);
  lines.push('', '## Description', issue.description || '(none)');
  if (issue.comments.length) {
    lines.push('', '## Recent comments');
    for (const comment of issue.comments) {
      const day = new Date(comment.at).toISOString().slice(0, 10);
      lines.push(`- ${comment.author} (${day}): ${comment.body}`);
    }
  }
  return lines.join('\n');
}

function codeSection(key: string, code: IssueCode | null) {
  if (!code || (!code.diff.trim() && code.files.length === 0)) {
    return [
      '# Code change',
      `No branch or commit in the repository mentions ${key}. Use the tools to find the code the issue is about (search for words from the summary), and say in "Open questions" that the change itself was not found.`,
    ].join('\n');
  }
  const lines = ['# Code change'];
  if (code.branch) {
    lines.push(
      `Branch: ${code.branch}${code.base ? ` (from ${code.base})` : ''}.`,
    );
  }
  if (code.commits.length) {
    lines.push('', '## Commits', ...code.commits.slice(0, COMMITS_MAX));
  }
  if (code.files.length) {
    const files = code.files.slice(0, FILES_MAX);
    const more = code.files.length - files.length;
    lines.push(
      '',
      '## Files changed',
      ...files,
      ...(more > 0 ? [`… and ${more} more`] : []),
    );
  }
  if (code.diff.trim()) {
    lines.push('', '## Diff', '```diff', trimText(code.diff, DIFF_MAX), '```');
  }
  return lines.join('\n');
}
