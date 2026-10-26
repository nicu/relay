import { createElement } from 'react';
import type { Issue } from '../../shared/data/models';
import { epicList } from '../../shared/data/queries';
import { isBlocksType, relationChoices } from '../../shared/issue-relations';
import { readIssueDetails } from '../data/useIssueDetails';
import { readIssueList } from '../data/useIssueList';
import { useMutation } from '../data/useMutation';
import { Icon } from '../primitives';
import type { MenuEntry } from './useContextMenu';
import {
  ISSUE_SEARCH,
  issueMenuEntry,
  useIssueCandidates,
} from './useIssueCandidates';
import type { FieldMenu } from './useIssueFieldMenus';

/** Issues a relation's menu offers before anything is typed. */
const OFFERED_MAX = 30;

type Choice = ReturnType<typeof relationChoices>[number];

const nothing = () => undefined;

/**
 * An issue's link menus (`issue.addRelation`, `issue.addBlocker`): the
 * relations the site has (Blocked by and Blocks first), each opening the
 * issues to link it to: its epic's open ones, then the recently open and
 * My work's; typing finds any stored issue. A pick goes to Jira through
 * the outbox (a draft's once both are in Jira), and undoes.
 */
export function useRelationMenus() {
  const add = useMutation('issueRelationAdd');
  const candidates = useIssueCandidates();

  /** What a relation's menu needs: the rows to offer, and how a pick runs. */
  const load = async (key: string) => {
    const details = await readIssueDetails(key);
    if (!details) return null;
    const epicKey = details.issue.epic?.key;
    const siblings = epicKey ? await readIssueList(epicList(epicKey)) : [];
    const open = (issue: Issue) => issue.status.category !== 'done';
    const pool = [
      ...siblings.filter(open),
      ...candidates.issues,
      ...siblings.filter((issue) => !open(issue)),
    ];
    const pick = (choice: Choice) => (issue: Issue) =>
      void add.run({
        key,
        otherKey: issue.key,
        type: choice.type.name,
        side: choice.side,
      });
    // Not itself, nor what's already linked this way.
    const linked = (choice: Choice) =>
      new Set([
        key,
        ...details.related
          .filter((item) => item.relation === choice.label)
          .map((item) => item.key),
      ]);
    const rows = (choice: Choice): MenuEntry[] => {
      const skip = linked(choice);
      const offered: Issue[] = [];
      for (const issue of pool) {
        if (skip.has(issue.key) || offered.length >= OFFERED_MAX) continue;
        skip.add(issue.key);
        offered.push(issue);
      }
      return offered.length > 0
        ? offered.map((issue) =>
            issueMenuEntry(issue, () => pick(choice)(issue)),
          )
        : [{ label: 'Type to find an issue', enabled: false, run: nothing }];
    };
    const find = (choice: Choice) => async (query: string) => {
      const skip = linked(choice);
      return (await candidates.find(pick(choice))(query)).filter(
        (entry) => !('issueKey' in entry) || !skip.has(entry.issueKey ?? ''),
      );
    };
    return { choices: relationChoices(details.linkTypes), rows, find };
  };

  /** Link to issue ▸ Blocked by ▸ the issues, Blocks ▸ …, Relates to ▸ … */
  const relation = async (key: string): Promise<FieldMenu | null> => {
    const loaded = await load(key);
    if (!loaded) return null;
    return {
      entries: loaded.choices.map((choice) => ({
        label: choice.label,
        lead: createElement(Icon, {
          name: isBlocksType(choice.type) ? 'ban' : 'link',
          size: 'sm',
        }),
        submenu: () => loaded.rows(choice),
        find: loaded.find(choice),
        run: nothing,
      })),
      options: { label: `Link ${key} to an issue` },
    };
  };

  /** The issues to pick one `key` is blocked by. */
  const blocker = async (key: string): Promise<FieldMenu | null> => {
    const loaded = await load(key);
    if (!loaded) return null;
    const choice =
      loaded.choices.find(
        (one) => isBlocksType(one.type) && one.side === 'inward',
      ) ?? loaded.choices[0];
    if (!choice) return null;
    return {
      entries: loaded.rows(choice),
      options: {
        label: `${key} is blocked by`,
        search: ISSUE_SEARCH,
        find: loaded.find(choice),
      },
    };
  };

  return { relation, blocker };
}
