import { useState } from 'react';
import { commandEntry } from '../view-models/commandEntry';
import { projectOfShown, type PageView } from '../../shared/pages';
import type { LogTimeRequest } from '../../shared/worklog-form';
import { readWorklog, readWorklogDraft } from '../data/useWorklogs';
import { decisionDraft } from '../../shared/decisions';
import { useAttachToIssue } from '../data/useAttachFiles';
import { readDecisions } from '../data/useDecisions';
import { readIssueDetails } from '../data/useIssueDetails';
import { selectedText } from '../lib/selectedText';
import type {
  ChangeSetReviewRequest,
  DecisionRequest,
  MoveRequest,
  NewIssueRequest,
  PluginSettingsRequest,
  RuleDraftRequest,
  PlaybookRunRequest,
} from '../view-models/dialogRequests';
import type { SettingsRequest } from './useSettingsNavigation';
import { pickFiles } from './pickFiles';
import { runCommand, useCommandHandler } from './useCommands';
import { useReviewQueue } from './useReviewQueue';
import { useStore } from './useStore';
import { useContextMenu } from './useContextMenu';
import { menuOrigin } from './menuHost';

/**
 * What the window has open over its page, and the commands that open it: a
 * command with something to choose ends here (a dialog, the file picker).
 */
export function useWindowDialogs({
  page,
  listIssue,
  shownIssue,
}: {
  page: PageView;
  listIssue: string | null;
  shownIssue: () => string | null | undefined;
}) {
  const [settings, setSettings] = useState<SettingsRequest | null>(null);
  const [ruleDraft, setRuleDraft] = useState<RuleDraftRequest | null>(null);
  const [recheck, setRecheck] = useState(false);
  const [logTime, setLogTime] = useState<LogTimeRequest | null>(null);
  const [move, setMove] = useState<MoveRequest | null>(null);
  const [newIssue, setNewIssue] = useState<NewIssueRequest | null>(null);
  const [changeReview, setChangeReview] =
    useState<ChangeSetReviewRequest | null>(null);
  const [decision, setDecision] = useState<DecisionRequest | null>(null);
  const [playbook, setPlaybook] = useState<PlaybookRunRequest | null>(null);
  const [pluginSettings, setPluginSettings] =
    useState<PluginSettingsRequest | null>(null);
  // Controls of a page's own, in a dialog that saves as they change.
  const [editing, setEditing] = useState<
    'quickActions' | 'testingInstructions' | null
  >(null);

  // By id, read as stored now: one that's gone opens nothing.
  useCommandHandler('worklogs.edit', async ({ id }) => {
    const worklog = await readWorklog(id);
    if (worklog) setLogTime({ worklog });
  });
  useCommandHandler('timesheet.editDraft', async ({ id }) => {
    const draft = await readWorklogDraft(id);
    if (draft) setLogTime({ draft });
  });
  // New issue: in the page's project (an issue's key names it) and, on an
  // epic's page, in that epic.
  useCommandHandler('issues.create', (params) =>
    setNewIssue({
      projectKey:
        params?.projectKey ?? projectOfShown(page.pageIssue ?? listIssue),
      // An epic belongs to no epic.
      epicKey:
        params?.type === 'epic'
          ? undefined
          : (params?.epicKey ?? page.epicKey ?? undefined),
      type: params?.type,
    }),
  );
  // Log time on the issue asked for, else the one the window shows.
  useCommandHandler('worklogs.log', (params) => {
    const key = params?.key ?? shownIssue();
    if (key) setLogTime({ key });
  });
  // Timer time you forgot to time, on the issue asked for or shown.
  useCommandHandler('timers.addTime', (params) => {
    const key = params?.key ?? shownIssue();
    if (key) setLogTime({ key, timer: true });
  });
  // A playbook's run (docs/plans/playbooks.md › Playbooks): its dialog on
  // the issue asked for, else the one shown; or a menu of them to pick.
  useCommandHandler('playbooks.open', ({ id, key }) => {
    const issue = key ?? shownIssue();
    if (issue) setPlaybook({ id, key: issue });
  });
  const playbooks = useStore('playbooks');
  const openMenu = useContextMenu();
  useCommandHandler('playbooks.pick', (params) => {
    const key = params?.key ?? shownIssue();
    if (!key) return;
    void openMenu(
      [
        { header: `Run on ${key}` },
        ...playbooks.map((one) => ({
          label: one.name,
          ...(one.description ? { meta: one.description } : {}),
          run: () => setPlaybook({ id: one.id, key }),
        })),
        { separator: true },
        commandEntry(
          'nav.playbooks',
          () => void runCommand('nav.playbooks', undefined),
          { label: 'Edit playbooks…' },
        ),
      ],
      menuOrigin(),
      { label: `Run a playbook on ${key}` },
    );
  });
  // A plugin's settings (docs/plugins.md › Settings): its dialog, and
  // what asked for them once saved.
  useCommandHandler('plugins.settings', (params) => setPluginSettings(params));
  // A move whose screen wants something: its dialog.
  useCommandHandler('issues.moveWithFields', (params) => setMove(params));
  // Attach files from disk to the issue asked for, else the one shown.
  const attachToIssue = useAttachToIssue();
  useCommandHandler('issues.attachFile', (params) => {
    const key = params?.key ?? shownIssue();
    if (!key) return;
    void pickFiles().then((files) => {
      if (files.length > 0) void attachToIssue(key, files);
    });
  });
  // What waits for review (docs/plans/change-sets.md): change sets and MCP
  // requests. The one asked for (a skill run here, an undo), else the oldest
  // waiting, stepping on.
  const waiting = useReviewQueue().items;
  useCommandHandler('changes.review', (params) => {
    const id = params?.id ?? waiting[0]?.id;
    if (!id) {
      void runCommand('app.toast', { message: 'Nothing waits for review.' });
      return;
    }
    setChangeReview({ id, queue: !params?.id });
  });
  // A decision to record (docs/plans/decision-record.md), prefilled from
  // the issue and comment asked for and the text given, else selected now.
  useCommandHandler('decisions.record', ({ key, commentId, text }) => {
    const picked = text ?? selectedText();
    void readIssueDetails(key).then((details) => {
      const comment = commentId
        ? details?.comments.find((one) => one.id === commentId)
        : undefined;
      const draft = details
        ? decisionDraft({
            issue: details.issue,
            comment,
            text: picked,
            now: Date.now(),
          })
        : { error: `${key} isn’t stored.` };
      if ('error' in draft) {
        void runCommand('app.toast', { message: draft.error });
        return;
      }
      setDecision({ mode: 'add', draft });
    });
  });
  // One of an epic's decisions, to edit.
  useCommandHandler('decisions.edit', ({ epicKey, id }) => {
    void readDecisions(epicKey).then((decisions) => {
      const found = decisions.find((one) => one.id === id);
      if (found) setDecision({ mode: 'edit', decision: found });
      else
        void runCommand('app.toast', {
          message: 'That decision no longer exists.',
        });
    });
  });
  // The issue quick actions (the composer's and Ask the Assistant's "Edit
  // quick actions…") and the Testing instructions condition's field.
  useCommandHandler('quickActions.edit', () => setEditing('quickActions'));
  useCommandHandler('rules.editTestingInstructions', () =>
    setEditing('testingInstructions'),
  );
  // The Settings modal, over whatever this window shows.
  useCommandHandler('settings.open', (params) =>
    setSettings({ section: params?.section, row: params?.row }),
  );
  useCommandHandler('settings.close', () => setSettings(null));

  return {
    settings,
    ruleDraft,
    recheck,
    logTime,
    move,
    newIssue,
    changeReview,
    decision,
    playbook,
    pluginSettings,
    editing,
    setSettings,
    setRuleDraft,
    setRecheck,
    setLogTime,
    setMove,
    setNewIssue,
    setChangeReview,
    setDecision,
    setPlaybook,
    setPluginSettings,
    setEditing,
  };
}

export type WindowDialogs = ReturnType<typeof useWindowDialogs>;
