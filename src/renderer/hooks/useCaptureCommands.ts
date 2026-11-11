import { captureTargets, type CaptureSummary } from '../../shared/capture';
import type { InboxItem } from '../../shared/data/inbox';
import type { Issue } from '../../shared/data/models';
import { readIssueList } from '../data/useIssueList';
import { findIssuesOnce } from '../data/useIssueSearch';
import { readSkills } from '../data/useSkills';
import { menuOrigin } from './menuHost';
import { runCommand, useCommandHandler } from './useCommands';
import { useContextMenu, type MenuEntry } from './useContextMenu';
import {
  candidateIssues,
  ISSUE_SEARCH,
  issueMenuEntry,
} from './useIssueCandidates';
import type { useNavigation } from './useNavigation';
import { readStore } from './useStore';

/** Issues the menu offers before anything is typed. */
const OFFERED_MAX = 30;

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** A command whose failure the window says in its toast. */
const attempt = async <T>(run: () => Promise<T>): Promise<T | undefined> => {
  try {
    return await run();
  } catch (error) {
    void runCommand('app.toast', { message: messageOf(error) });
    return undefined;
  }
};

/**
 * Capture's window-wide command (docs/plans/capture.md): `capture.show`, a
 * capture in Inbox, open (the global shortcut, ⌘K's found captures). Inbox
 * reveals it once its read has it.
 */
export function useCaptureCommands(
  navigation: Pick<ReturnType<typeof useNavigation>, 'go'>,
) {
  useCommandHandler('capture.show', ({ id }) => {
    navigation.go('needs-me');
    void runCommand('inbox.reveal', { ids: [`capture:${id}`] });
  });
}

/**
 * The issues to choose for a capture: the one it's linked to and those it
 * names first, then the recently open and My work's; typing finds any
 * stored issue.
 */
async function issueChoices(
  targets: readonly string[],
  pick: (issue: Pick<Issue, 'key'>) => void,
): Promise<{
  entries: MenuEntry[];
  find: (query: string) => Promise<MenuEntry[]>;
}> {
  const named = (
    await Promise.all(
      targets.map(async (key) => {
        const [found] = await findIssuesOnce(key, 1);
        return found?.key === key ? found : null;
      }),
    )
  ).filter((issue): issue is Issue => !!issue);
  const unknown = targets.filter((key) => !named.some((i) => i.key === key));
  const pool = candidateIssues(
    readStore('issues.tabs'),
    await readIssueList('assigned'),
  ).filter((issue) => !targets.includes(issue.key));
  const row = (issue: Issue) => issueMenuEntry(issue, () => pick(issue));
  const entries: MenuEntry[] = [
    ...named.map(row),
    // Named in the text but not stored: still a key Jira may know.
    ...unknown.map((key) => ({
      label: key,
      issueKey: key,
      run: () => pick({ key }),
    })),
    ...(named.length + unknown.length > 0 && pool.length > 0
      ? [{ separator: true } as const]
      : []),
    ...pool.slice(0, OFFERED_MAX).map(row),
  ];
  return {
    entries: entries.length
      ? entries
      : [{ label: 'Type to find an issue', enabled: false, run: () => {} }],
    find: async (query) => (await findIssuesOnce(query, OFFERED_MAX)).map(row),
  };
}

/** A capture's actions in the window, each on the capture it's given. */
export interface CaptureActions {
  comment(capture: CaptureSummary): void;
  link(capture: CaptureSummary): void;
  draft(capture: CaptureSummary): void;
  save(capture: CaptureSummary): void;
  remove(capture: CaptureSummary): void;
  /** Extract tickets, bugs, decisions…: the skills that read text. */
  extract(capture: CaptureSummary): void;
}

/**
 * Inbox's captures' commands (⌘K under the open item, its panel's buttons,
 * a row's menu): each chooses what it needs, then runs the main command
 * that takes the capture's id and explicit targets. The returned actions
 * take any capture (a row's menu); the commands, the open one.
 */
export function useCaptureItemCommands(
  item: InboxItem | undefined,
): CaptureActions {
  const openMenu = useContextMenu();
  const open = item?.capture;

  const chooseIssue = async (
    capture: CaptureSummary,
    label: string,
    run: (key: string) => Promise<unknown>,
    extra: MenuEntry[] = [],
  ) => {
    const origin = menuOrigin();
    const { entries, find } = await issueChoices(
      captureTargets(capture),
      (issue) => void attempt(() => run(issue.key)),
    );
    void openMenu([...extra, ...entries], origin, {
      label,
      search: ISSUE_SEARCH,
      find,
    });
  };

  const actions: CaptureActions = {
    comment: (capture) =>
      void chooseIssue(capture, 'Comment with the capture on', (key) =>
        runCommand('capture.comment', { id: capture.id, key }),
      ),
    link: (capture) => {
      const unlink: MenuEntry[] = capture.issueKey
        ? [
            {
              label: `Unlink from ${capture.issueKey}`,
              run: () =>
                void attempt(() =>
                  runCommand('capture.link', { id: capture.id, key: null }),
                ),
            },
            { separator: true },
          ]
        : [];
      void chooseIssue(
        capture,
        'Link the capture to',
        (key) => runCommand('capture.link', { id: capture.id, key }),
        unlink,
      );
    },
    draft: (capture) =>
      void attempt(async () => {
        const made = await runCommand('capture.newDraft', { id: capture.id });
        if (made?.key) void runCommand('issue.open', { key: made.key });
      }),
    save: (capture) =>
      void attempt(async () => {
        await runCommand('capture.saveToKnowledge', { id: capture.id });
        void runCommand('app.toast', {
          message: 'Saved to knowledge: ⌘K finds it once it’s indexed.',
        });
      }),
    remove: (capture) =>
      void attempt(() => runCommand('capture.delete', { ids: [capture.id] })),
    extract: (capture) => {
      const origin = menuOrigin();
      void readSkills().then((skills) => {
        const reading = skills.filter((skill) => skill.reads.includes('text'));
        const entries: MenuEntry[] = reading.length
          ? reading.map((skill) => ({
              label: skill.name,
              run: () =>
                void attempt(async () => {
                  const started = await runCommand('capture.runSkill', {
                    id: capture.id,
                    skillId: skill.id,
                  });
                  if (started) {
                    void runCommand('assistant.showConversation', {
                      id: started.conversationId,
                    });
                  }
                }),
            }))
          : [
              {
                label: 'No skill reads text: add one in Settings › Assistant',
                enabled: false,
                run: () => {},
              },
            ];
        void openMenu(
          [{ header: 'Extract from the capture' }, ...entries],
          origin,
          { label: 'Extract from the capture' },
        );
      });
    },
  };

  const on = (run: (capture: CaptureSummary) => void) => () => {
    if (open) run(open);
  };
  useCommandHandler('capture.commentOnIssue', on(actions.comment), !!open);
  useCommandHandler('capture.linkToIssue', on(actions.link), !!open);
  useCommandHandler('capture.draftIssue', on(actions.draft), !!open);
  useCommandHandler('capture.addToKnowledge', on(actions.save), !!open);
  useCommandHandler('capture.deleteOpen', on(actions.remove), !!open);
  useCommandHandler('capture.extract', on(actions.extract), !!open);
  return actions;
}
