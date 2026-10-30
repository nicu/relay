import { createElement } from 'react';
import type { Issue } from '../../shared/data/models';
import { epicList } from '../../shared/data/queries';
import { isIssueKey } from '../../shared/issue-key';
import { isBlocksType, relationChoices } from '../../shared/issue-relations';
import { readIssueDetails } from '../data/useIssueDetails';
import { readIssueList } from '../data/useIssueList';
import { findIssuesOnce } from '../data/useIssueSearch';
import { useMutation } from '../data/useMutation';
import { Icon } from '../primitives';
import { runCommand } from './useCommands';
import type { MenuEntry } from './useContextMenu';
import {
  candidateIssues,
  ISSUE_SEARCH,
  issueMenuEntry,
} from './useIssueCandidates';
import type { FieldMenu } from './useIssueFieldMenus';
import { readStore } from './useStore';

/** Issues a relation's menu offers before anything is typed. */
const OFFERED_MAX = 30;
/** Fewer stored matches than this, and Jira is asked too. */
const STORED_ENOUGH = 8;
/** How long Jira may hold up the stored matches, in ms. */
const JIRA_WAIT = 2000;

type Choice = ReturnType<typeof relationChoices>[number];

const nothing = () => undefined;

/** What Jira has for what's typed: the key, else its text. Never throws. */
async function inJira(query: string): Promise<Issue[]> {
  if (!navigator.onLine || query.length < 2) return [];
  const key = query.toUpperCase();
  const asked = isIssueKey(key)
    ? runCommand('issues.lookup', { key }).then((found) =>
        found?.found ? findIssuesOnce(found.key, 1) : [],
      )
    : runCommand('issues.textSearch', { text: query }).then(
        (issues) => issues ?? [],
      );
  return Promise.race([
    asked.catch((): Issue[] => []),
    new Promise<Issue[]>((done) => setTimeout(() => done([]), JIRA_WAIT)),
  ]);
}

/**
 * An issue's link menus (`issue.addRelation`, `issue.addBlocker`): the
 * relations the site has (Blocked by and Blocks first), each opening the
 * issues to link it to: its epic's open ones, then the recently open and
 * My work's; typing finds any stored issue, and online asks Jira when few
 * match. A pick goes to Jira through the outbox (a draft's once both are in
 * Jira), and undoes. Everything is read as a menu opens, so the issue menus
 * can hold this without watching the tabs or My work.
 */
export function useRelationMenus() {
  const add = useMutation('issueRelationAdd');

  /** What a relation's menu needs: the rows to offer, and how a pick runs. */
  const load = async (key: string) => {
    const details = await readIssueDetails(key);
    if (!details) return null;
    const epicKey = details.issue.epic?.key;
    const [siblings, assigned] = await Promise.all([
      epicKey ? readIssueList(epicList(epicKey)) : [],
      readIssueList('assigned'),
    ]);
    const open = (issue: Issue) => issue.status.category !== 'done';
    const pool = [
      ...siblings.filter(open),
      ...candidateIssues(readStore('issues.tabs'), assigned),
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
      const stored = await findIssuesOnce(query, OFFERED_MAX);
      const further = stored.length < STORED_ENOUGH ? await inJira(query) : [];
      return [...stored, ...further].flatMap((issue) => {
        if (skip.has(issue.key)) return [];
        skip.add(issue.key);
        return [issueMenuEntry(issue, () => pick(choice)(issue))];
      });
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
