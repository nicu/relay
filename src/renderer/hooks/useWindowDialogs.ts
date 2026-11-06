import { useState } from 'react';
import { projectOfShown, type PageView } from '../../shared/pages';
import type { LogTimeRequest } from '../../shared/worklog-form';
import { useAttachToIssue } from '../data/useAttachFiles';
import type { MoveRequest } from '../containers/MoveIssueContainer';
import type { NewIssueRequest } from '../containers/NewIssueContainer';
import type { RuleDraftRequest } from '../containers/RuleFromEventContainer';
import type { SettingsRequest } from '../containers/SettingsContainer';
import { pickFiles } from './pickFiles';
import type { PluginFormRequest } from './usePluginForm';
import { useCommandHandler } from './useCommands';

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
  const [editingGroup, setEditingGroup] = useState<string | null>(null);
  // A plugin's form; `id` changes with each ask, so asking again (the
  // plugin refused an answer) opens it anew with its errors.
  const [pluginForm, setPluginForm] = useState<
    (PluginFormRequest & { id: number }) | null
  >(null);

  useCommandHandler('plugins.ask', (params) =>
    setPluginForm((was) => ({ ...params, id: (was?.id ?? 0) + 1 })),
  );

  useCommandHandler('worklog.edit', ({ worklog }) => setLogTime({ worklog }));
  useCommandHandler('timesheet.editDraft', ({ draft }) =>
    setLogTime({ draft }),
  );
  // New issue: in the page's project (an issue's key names it) and, on an
  // epic's page, in that epic.
  useCommandHandler('issue.create', (params) =>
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
  useCommandHandler('worklog.log', (params) => {
    const key = params?.key ?? shownIssue();
    if (key) setLogTime({ key });
  });
  // A move whose screen wants something: its dialog.
  useCommandHandler('issue.moveWithFields', (params) => setMove(params));
  // Attach files from disk to the issue asked for, else the one shown.
  const attachToIssue = useAttachToIssue();
  useCommandHandler('issue.attachFile', (params) => {
    const key = params?.key ?? shownIssue();
    if (!key) return;
    void pickFiles().then((files) => {
      if (files.length > 0) void attachToIssue(key, files);
    });
  });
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
    editingGroup,
    pluginForm,
    setSettings,
    setRuleDraft,
    setRecheck,
    setLogTime,
    setMove,
    setNewIssue,
    setEditingGroup,
    setPluginForm,
  };
}

export type WindowDialogs = ReturnType<typeof useWindowDialogs>;
