import { commandEntry } from '../view-models/commandEntry';
import { agentLabel, type AgentSubject } from '../../shared/agents';
import type { Conversation } from '../../shared/conversations';
import {
  quickActionLabel,
  quickActionsFor,
  type QuickActionPlace,
  type Skill,
} from '../../shared/skills';
import { DEFAULT_PREFERENCES } from '../../shared/settings';
import { useSkills } from '../data/useSkills';
import { skillIcon } from '../view-models/conversationEntries';
import type { MenuEntry } from './useContextMenu';
import { runCommand } from './useCommands';
import { useOpenInAgent } from './useOpenInAgent';
import { useStore } from './useStore';
import { iconLead } from '../view-models/menuLeads';

/**
 * A skill as a menu row, the one look for skills in every menu (`/`,
 * ⌘K's skills, an issue's Ask the Assistant ▸): its icon as the lead, at the
 * size of the issue menu's other icons, then its name (`label`).
 */
export function skillMenuEntry(
  skill: Skill,
  run: () => void,
  label = skill.name,
): MenuEntry {
  return {
    label,
    lead: iconLead(skillIcon(skill.icon)),
    run,
  };
}

/**
 * A chat's skills (reference/assistant-current §6): every one of its
 * scope for `/` (its place's quick actions first, as ticked in Settings or
 * an Inbox item's own, then the rest), and running one in the chat shown,
 * on its target (main asks which issue when it tags several). With no chat
 * yet, `start` starts one (the Assistant page's new chat, with its scope),
 * else one about `issueKey` is made by the run (`onStarted` has its id).
 * With an outside app picked on Ask's ⌄ (`composerSendTo`), a skill opens
 * there instead, about the same subject.
 */
export function useChatSkills({
  place,
  issueKey,
  conversation,
  onStarted,
  start,
  subject,
}: {
  place: QuickActionPlace;
  /** With no chat yet: the issue a run is about (the side panel's). */
  issueKey?: string;
  conversation?: Conversation;
  onStarted?: (conversationId: string) => void;
  /** Starts a chat with the skill while there is none. */
  start?: (skillId: string) => void;
  /** What a chat not started yet is about, for an outside app. */
  subject?: () => AgentSubject;
}) {
  const prefs = useStore('app.preferences') ?? DEFAULT_PREFERENCES;
  const hasRepos = prefs.repositories.length > 0;
  const skills = useSkills().data ?? [];
  const quick = quickActionsFor(place, prefs.quickActions, skills, hasRepos);
  const scope = place === 'general' ? 'general' : 'issue';
  const rest = skills.filter(
    (skill) =>
      skill.scope === scope &&
      (hasRepos || !skill.needsCode) &&
      !quick.includes(skill),
  );

  const sendTo = prefs.composerSendTo;
  const openInAgent = useOpenInAgent();
  /** What an outside app is told: the chat's tags and scope, else the issue. */
  const outsideSubject = (): AgentSubject => {
    if (conversation) {
      return {
        ...(conversation.tags.length > 0 ? { tags: conversation.tags } : {}),
        ...(conversation.scope ? { scope: conversation.scope } : {}),
      };
    }
    if (issueKey) return { tags: [issueKey] };
    return subject?.() ?? {};
  };

  const run = (skillId: string) => {
    if (sendTo !== 'assistant') {
      void openInAgent(
        {
          target: sendTo,
          skillId,
          conversationId: conversation?.id,
          ...outsideSubject(),
        },
        conversation ? undefined : onStarted,
      );
      return;
    }
    if (conversation) {
      void runCommand('assistant.runSkill', {
        skillId,
        conversationId: conversation.id,
      });
      return;
    }
    if (start) {
      start(skillId);
      return;
    }
    if (!issueKey) return;
    void runCommand('assistant.runSkill', { skillId, issueKey }).then(
      (made) => made && onStarted?.(made.conversationId),
    );
  };

  const entry = (skill: Skill) =>
    skillMenuEntry(skill, () => run(skill.id), quickActionLabel(place, skill));
  const menu: MenuEntry[] = [
    {
      header:
        sendTo === 'assistant' ? 'Skills' : `Skills in ${agentLabel(sendTo)}`,
    },
    ...quick.map(entry),
    ...(quick.length > 0 && rest.length > 0
      ? [{ separator: true } as const]
      : []),
    ...rest.map(entry),
    { separator: true },
    // An issue's quick actions are the user's pick; the other places' fixed.
    ...(place === 'issue'
      ? [
          commandEntry(
            'quickActions.edit',
            () => void runCommand('quickActions.edit', undefined),
          ),
        ]
      : []),
    commandEntry('nav.skills', () => void runCommand('nav.skills', undefined), {
      label: 'Edit skills…',
    }),
  ];

  return {
    /** `/`: every skill of the scope. */
    menu,
    run,
  };
}
