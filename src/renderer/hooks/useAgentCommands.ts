import {
  AGENT_TARGETS,
  readsRelayNote,
  type AgentTarget,
} from '../../shared/agents';
import { issueSkills, quickActionsFor } from '../../shared/skills';
import { DEFAULT_PREFERENCES } from '../../shared/settings';
import { readSkills } from '../data/useSkills';
import { skillMenuEntry } from './useChatSkills';
import { runCommand, useCommandHandler } from './useCommands';
import type { MenuEntry } from './useContextMenu';
import { useOpenInAgent } from './useOpenInAgent';
import { readStore } from './useStore';

/**
 * The window's Open in… commands: the issue in the default outside app
 * (preference `agentDefault`) or in one by name. Mount once per window.
 */
export function useAgentCommands() {
  const open = useOpenInAgent();
  const openIssue = (key: string, target?: AgentTarget, skillId?: string) => {
    const prefs = readStore('app.preferences') ?? DEFAULT_PREFERENCES;
    void open({
      target: target ?? prefs.agentDefault,
      tags: [key],
      ...(skillId ? { skillId } : {}),
    });
  };
  useCommandHandler('issues.openInAgent', ({ key, target, skillId }) =>
    openIssue(key, target, skillId),
  );
}

/**
 * What Open in… says first when the app can't read Relay's data (no MCP
 * client of its kind set up, or the server off), and the way to set one up.
 */
export function cantReadEntries(note: string | undefined): MenuEntry[] {
  if (!note) return [];
  return [
    { label: note, enabled: false, run: () => {} },
    {
      label: 'Set up in Settings › Access…',
      run: () => void runCommand('settings.open', { section: 'access' }),
    },
    { separator: true },
  ];
}

/**
 * "Open in ▸" for an issue's menu: each outside app, opening the issue as
 * it is or with one of its quick actions (Edit quick actions…).
 */
export async function issueAgentEntries(key: string): Promise<MenuEntry[]> {
  const skills = await readSkills();
  const prefs = readStore('app.preferences') ?? DEFAULT_PREFERENCES;
  const hasRepos = prefs.repositories.length > 0;
  const quick = quickActionsFor('issue', prefs.quickActions, skills, hasRepos);
  const others = issueSkills(skills).filter(
    (skill) => !quick.includes(skill) && (hasRepos || !skill.needsCode),
  );
  const mcp = readStore('mcp.status');
  return AGENT_TARGETS.map((info) => ({
    label: info.label,
    submenu: () => [
      ...cantReadEntries(readsRelayNote(info.target, mcp, prefs.mcpServer)),
      {
        label: `${key} as it is`,
        run: () =>
          void runCommand('issues.openInAgent', { key, target: info.target }),
      },
      ...(quick.length + others.length > 0
        ? [{ separator: true } as const]
        : []),
      ...quick.map((skill) =>
        skillMenuEntry(skill, () => void openSkill(info.target, skill.id)),
      ),
      ...(others.length > 0
        ? [
            {
              label: quick.length > 0 ? 'More skills' : 'Skills',
              overflow: quick.length > 0,
              submenu: () =>
                others.map((skill) =>
                  skillMenuEntry(
                    skill,
                    () => void openSkill(info.target, skill.id),
                  ),
                ),
              run: () => {},
            },
          ]
        : []),
    ],
    run: () => {},
  }));

  function openSkill(target: AgentTarget, skillId: string) {
    return runCommand('issues.openInAgent', { key, target, skillId });
  }
}
