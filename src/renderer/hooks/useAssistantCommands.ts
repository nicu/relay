import { issueSkills, quickActionsFor, type Skill } from '../../shared/skills';
import { commandEntry } from '../view-models/commandEntry';
import { DEFAULT_PREFERENCES } from '../../shared/settings';
import { readSkills } from '../data/useSkills';
import { selectedText } from '../lib/selectedText';
import { menuOrigin } from './menuHost';
import { requestChatFocus, showChat } from './useAssistantChat';
import { skillMenuEntry } from './useChatSkills';
import { runCommand, useCommandHandler } from './useCommands';
import { useContextMenu, type MenuEntry } from './useContextMenu';
import {
  selectConversation,
  useConversationCursor,
} from './useConversationCursor';
import { showFieldInIssue } from './useFieldTabRequest';
import { readStore } from './useStore';

/**
 * Ask the Assistant about an issue: the quick actions (Settings ›
 * Assistant), the issue's other skills in a submenu, each running
 * `issue.runSkill`; then a chat about it (`assistant.chatAbout`: `#KEY` in
 * the box) and the Skills page. The issue menu's submenu and
 * `issue.askAssistant`'s menu. Skills that need code stay out while no
 * repository is linked.
 */
export async function issueSkillEntries(key: string): Promise<MenuEntry[]> {
  // The selection as the menu opens: a skill that reads text runs on it.
  const text = selectedText();
  const skills = await readSkills();
  const prefs = readStore('app.preferences') ?? DEFAULT_PREFERENCES;
  const hasRepos = prefs.repositories.length > 0;
  const quick = quickActionsFor('issue', prefs.quickActions, skills, hasRepos);
  const others = issueSkills(skills).filter(
    (skill) => !quick.includes(skill) && (hasRepos || !skill.needsCode),
  );
  const entryOf = (skill: Skill): MenuEntry =>
    skillMenuEntry(
      skill,
      () =>
        void runCommand('issue.runSkill', {
          key,
          skillId: skill.id,
          ...(text && skill.reads.includes('text') ? { text } : {}),
        }),
    );
  return [
    ...quick.map(entryOf),
    ...(others.length > 0
      ? [
          {
            label: quick.length > 0 ? 'More skills' : 'Skills',
            // "More" is no place: found skills read `Ask the Assistant`.
            overflow: quick.length > 0,
            submenu: () => others.map(entryOf),
            run: () => {},
          },
        ]
      : []),
    ...(quick.length + others.length > 0 ? [{ separator: true } as const] : []),
    commandEntry(
      'assistant.chatAbout',
      () => void runCommand('assistant.chatAbout', { key }),
      { label: 'Chat about it' },
    ),
    commandEntry(
      'quickActions.edit',
      () => void runCommand('quickActions.edit', undefined),
    ),
    commandEntry('nav.skills', () => void runCommand('nav.skills', undefined), {
      label: 'Edit skills…',
    }),
  ];
}

/**
 * The window's Assistant commands that show something: running a skill
 * on an issue in a new chat tagging it, then showing that chat
 * (`assistant.showConversation`: in the window's chat, or on the Assistant
 * page while it shows), the skills menu, and the Assistant page's
 * conversation and New conversation dialog. Mount once per window, with
 * `showAssistant` going to the Assistant page; while it's shown
 * (`assistantShown`) the page handles New conversation itself, so ⌘N is
 * its own there and New issue elsewhere.
 */
export function useAssistantCommands(
  showAssistant: () => void,
  assistantShown: boolean,
) {
  const openMenu = useContextMenu();
  const [, setCursor] = useConversationCursor();

  // Show in issue for a named field: the card showing the issue brings its
  // tab forward, else the issue opens with it (the chat card, the
  // Assistant page's context, the Activity entry). With none named, the
  // card showing the issue picks it.
  useCommandHandler(
    'issue.showSuggestion',
    ({ key, field }) => {
      if (field) showFieldInIssue(key, field);
    },
    true,
    true,
  );
  useCommandHandler('issue.runSkill', ({ key, skillId, text }) => {
    // Given, else what's selected now, for a skill that reads text.
    const picked = text ?? selectedText();
    void readSkills()
      .then((skills) => {
        const reads = skills.find((s) => s.id === skillId)?.reads ?? [];
        return runCommand('assistant.runSkill', {
          skillId,
          issueKey: key,
          ...(picked && reads.includes('text') ? { text: picked } : {}),
        });
      })
      .then(
        (started) =>
          started &&
          runCommand('assistant.showConversation', {
            id: started.conversationId,
          }),
      );
  });
  // A chat by id where the chat shows: the page's while it's open, else
  // the window's chat, pinned as its tab.
  useCommandHandler('assistant.showConversation', ({ id }) => {
    if (assistantShown) {
      selectConversation(id);
      return;
    }
    showChat({ conversationId: id });
    requestChatFocus();
  });
  useCommandHandler('issue.askAssistant', ({ key }) => {
    void issueSkillEntries(key).then((entries) =>
      openMenu([{ header: 'Ask the Assistant' }, ...entries], menuOrigin(), {
        label: `Ask the Assistant about ${key}`,
      }),
    );
  });
  useCommandHandler('assistant.openConversation', ({ id }) => {
    selectConversation(id);
    showAssistant();
  });
  useCommandHandler(
    'assistant.newConversation',
    () => {
      setCursor({ composing: true });
      showAssistant();
    },
    !assistantShown,
    true,
  );
}
