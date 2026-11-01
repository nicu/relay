import { createElement } from 'react';
import type { Issue } from '../../shared/data/models';
import { epicList } from '../../shared/data/queries';
import { isIssueKey } from '../../shared/issue-key';
import { isBlocksType, relationChoices } from '../../shared/issue-relations';
import {
  blockedByChoice,
  linkedKeys,
  relationPool,
  unlinkedIssues,
} from '../../shared/relation-choices';
import { readIssueFields } from '../data/useIssueDetails';
import { readIssueList } from '../data/useIssueList';
import { findIssuesOnce } from '../data/useIssueSearch';
import { useMutation } from '../data/useMutation';
import { Icon } from '../primitives';
import { nothing, type FieldMenu } from './fieldMenus/fieldMenu';
import { runCommand } from './useCommands';
import type { MenuEntry } from './useContextMenu';
import {
  candidateIssues,
  ISSUE_SEARCH,
  issueMenuEntry,
} from './useIssueCandidates';
import { readStore } from './useStore';

/** Issues a relation's menu offers before anything is typed. */
const OFFERED_MAX = 30;
/** Fewer stored matches than this, and Jira is asked too. */
const STORED_ENOUGH = 8;
/** How long Jira may hold up the stored matches, in ms. */
const JIRA_WAIT = 2000;

type Choice = ReturnType<typeof relationChoices>[number];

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
    const details = await readIssueFields(key);
    if (!details) return null;
    const epicKey = details.issue.epic?.key;
    const [siblings, assigned] = await Promise.all([
      epicKey ? readIssueList(epicList(epicKey)) : [],
      readIssueList('assigned'),
    ]);
    const pool = relationPool(
      siblings,
      candidateIssues(readStore('issues.tabs'), assigned),
    );
    const pick = (choice: Choice) => (issue: Issue) =>
      void add.run({
        key,
        otherKey: issue.key,
        type: choice.type.name,
        side: choice.side,
      });
    const linked = (choice: Choice) =>
      linkedKeys(key, details.related, choice.label);
    const rows = (choice: Choice): MenuEntry[] => {
      const offered = unlinkedIssues(pool, linked(choice), OFFERED_MAX);
      return offered.length > 0
        ? offered.map((issue) =>
            issueMenuEntry(issue, () => pick(choice)(issue)),
          )
        : [{ label: 'Type to find an issue', enabled: false, run: nothing }];
    };
    const find = (choice: Choice) => async (query: string) => {
      const stored = await findIssuesOnce(query, OFFERED_MAX);
      const further = stored.length < STORED_ENOUGH ? await inJira(query) : [];
      return unlinkedIssues([...stored, ...further], linked(choice)).map(
        (issue) => issueMenuEntry(issue, () => pick(choice)(issue)),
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
    const choice = blockedByChoice(loaded.choices);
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
