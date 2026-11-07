import { quickActionsFor, starterDetail } from '../../shared/skills';
import { DEFAULT_PREFERENCES } from '../../shared/settings';
import { useSkills } from '../data/useSkills';
import type { StarterView } from '../presenters/ConversationStartPresenter';
import { useChatSkills } from './useChatSkills';
import { useCommandHandler } from './useCommands';
import { useContextMenu } from './useContextMenu';
import { useStore } from './useStore';

/** Starter cards an empty chat offers. */
const STARTERS_MAX = 4;

/**
 * The shown chat's skills, wherever it sits (the side panel, the
 * Assistant page): `useChatSkills` (the menu, running one in the chat),
 * the empty chat's starter cards (the place's first quick actions, each
 * with its line), and `assistant.skills` at the focused element (⌘K);
 * the box's `/` menu has them as its Skills (`menu`).
 */
export function useAssistantSkills(
  options: Parameters<typeof useChatSkills>[0],
) {
  const skills = useChatSkills(options);
  const prefs = useStore('app.preferences') ?? DEFAULT_PREFERENCES;
  const stored = useSkills().data ?? [];
  const openMenu = useContextMenu();

  useCommandHandler('assistant.skills', () => {
    const at = document.activeElement;
    void openMenu(skills.menu, at instanceof HTMLElement ? at : undefined, {
      label: 'Skills',
    });
  });

  const starters: StarterView[] = quickActionsFor(
    options.place,
    prefs.quickActions,
    stored,
    prefs.repositories.length > 0,
  )
    .slice(0, STARTERS_MAX)
    .map((skill) => ({
      id: skill.id,
      name: skill.name,
      detail: starterDetail(skill.id, skill.prompt),
    }));

  return { ...skills, starters };
}
