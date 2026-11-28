// Issues: the Assistant on one. Its skills, an outside AI app, and the
// field suggestions a chat leaves on it (docs/assistant.md,
// docs/open-in-apps.md).

import { z } from 'zod';
import { checkedBy, command } from '../../operations';
import { isAgentTarget } from '../../agents';
import { isRichFieldId } from '../../rich-fields';

const key = z.string();

/** A field the Assistant writes: the description, or a rich-text one. */
const fieldTarget = z.union([
  z.literal('description'),
  checkedBy(isRichFieldId, 'a rich-text field'),
]);
const suggestion = z.object({ key, field: fieldTarget.optional() });

export const ISSUE_ASSISTANT_COMMANDS = {
  /**
   * Runs a skill on the issue in a new chat tagging it, and shows that
   * chat. `text`: what it runs on (else the page's selected text, for a
   * skill that reads it).
   */
  'issues.runSkill': command({
    host: 'window',
    title: 'Run skill',
    input: z.object({ key, skillId: z.string(), text: z.string().optional() }),
  }),
  /** The issue's skills as a menu (and a chat about it); the pick runs. */
  'issues.askAssistant': command({
    host: 'window',
    title: 'Ask the Assistant…',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Ask the Assistant about {key}…',
      keywords: 'assistant ai skill draft',
    },
    input: z.object({ key }),
  }),
  /**
   * The issue in the default outside app (preference `agentDefault`), or in
   * `target`; with a skill's ask when `skillId` is given.
   */
  'issues.openInAgent': command({
    keys: 'Mod+Shift+J',
    host: 'window',
    title: 'Open in default app',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Open {key} in my default AI app',
      keywords: 'claude codex chatgpt ai agent deeplink',
    },
    input: z.object({
      key,
      target: checkedBy(isAgentTarget, 'an outside AI app').optional(),
      skillId: z.string().optional(),
    }),
  }),
  /** ✦ Generate for the issue's field (`field`, else the description), then shows the chat it runs in. */
  'issues.generateField': command({
    host: 'window',
    title: 'Generate with Assistant',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Generate the description of {key} with the Assistant',
      keywords:
        'assistant ai write draft description testing release instructions',
    },
    input: suggestion,
  }),
  /**
   * A field suggestion (`field`, else the newest waiting): Accept writes
   * it to Jira (`assistant.applyReplyDraft`), Edit first opens it in the field's
   * inline editor, Discard drops it (`messageDraftState`, undoable), Show
   * unfolds its field and scrolls to it (the chat card's Show in issue).
   */
  'issues.acceptSuggestion': command({
    host: 'window',
    title: 'Accept suggestion',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Accept the Assistant’s suggestion for {key}',
      keywords: 'assistant ai save field write jira',
    },
    input: suggestion,
  }),
  'issues.editSuggestion': command({
    host: 'window',
    title: 'Edit suggestion first',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Edit the Assistant’s suggestion for {key}',
      keywords: 'assistant ai change field',
    },
    input: suggestion,
  }),
  'issues.discardSuggestion': command({
    host: 'window',
    title: 'Discard suggestion',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Discard the Assistant’s suggestion for {key}',
      keywords: 'assistant ai drop reject field',
    },
    input: suggestion,
  }),
  'issues.showSuggestion': command({
    host: 'window',
    title: 'Show in issue',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Show the Assistant’s suggestion for {key}',
      keywords: 'assistant ai field',
    },
    input: suggestion,
  }),
};
