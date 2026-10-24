import { useEffect, useState } from 'react';
import { bindingLabel } from '../../shared/keymap';
import { newIssueKey } from '../../shared/new-issue';
import {
  adfToEditor,
  editorToAdf,
  isEmptyAdf,
  type RichNode,
} from '../../shared/rich-text';
import { useMutation } from '../data/useMutation';
import { runCommand } from '../hooks/useCommands';
import { useMenuButton } from '../hooks/useContextMenu';
import { issueMenuEntry } from '../hooks/useIssueCandidates';
import { useMentions } from '../hooks/useMentions';
import { usePlatform } from '../hooks/usePlatform';
import { NewIssuePresenter } from '../presenters/NewIssuePresenter';
import { RichTextEditor } from '../primitives';

/** What the form starts with: the page's project and epic, when it has them. */
export interface NewIssueRequest {
  projectKey?: string;
  epicKey?: string;
}

interface Options {
  projects: string[];
  projectKey: string | null;
  types: { id: string; name: string }[];
  epics: { key: string; summary: string }[];
}

/** The type picked when the project's types load: a Task if it has one. */
const defaultType = (types: Options['types']) =>
  types.find((type) => type.name === 'Task') ?? types[0] ?? null;

/**
 * New issue (`issue.create`, ⌘N): created at once under a temporary key,
 * opened in its tab, and sent to Jira through the outbox, offline too.
 */
export function NewIssueContainer({
  request,
  onClose,
}: {
  request: NewIssueRequest;
  onClose: () => void;
}) {
  const { platform } = usePlatform();
  const create = useMutation('issueCreate');
  const mentions = useMentions();
  const [projectKey, setProjectKey] = useState(request.projectKey);
  const [options, setOptions] = useState<Options | null>(null);
  const [typeId, setTypeId] = useState<string | null>(null);
  const [epicKey, setEpicKey] = useState<string | null>(
    request.epicKey ?? null,
  );
  const [summary, setSummary] = useState('');
  const [description, setDescription] = useState<RichNode>(() =>
    adfToEditor(null),
  );
  const [assignToMe, setAssignToMe] = useState(true);
  const [error, setError] = useState<string | undefined>();
  const projectMenu = useMenuButton();
  const typeMenu = useMenuButton();
  const epicMenu = useMenuButton();

  // The project's types and epics (types from Jira when it's reachable).
  useEffect(() => {
    let current = true;
    void runCommand('issues.createOptions', { projectKey }).then((next) => {
      if (!current || !next) return;
      setOptions(next);
      setProjectKey(next.projectKey ?? undefined);
      setTypeId((was) =>
        next.types.some((type) => type.id === was)
          ? was
          : (defaultType(next.types)?.id ?? null),
      );
      setEpicKey((was) =>
        was && next.epics.some((epic) => epic.key === was) ? was : null,
      );
    });
    return () => {
      current = false;
    };
  }, [projectKey]);

  const type = options?.types.find((t) => t.id === typeId) ?? null;
  const epic = options?.epics.find((e) => e.key === epicKey) ?? null;
  const canCreate = !!projectKey && !!type && summary.trim().length > 0;

  // Create, or Save as draft (in Jira only once published).
  const submit = (draft = false) => {
    if (!projectKey || !type) {
      setError('Pick a project and a type.');
      return;
    }
    if (!summary.trim()) {
      setError('A new issue needs a title.');
      return;
    }
    const adf = editorToAdf(description);
    onClose();
    // A draft's key is main's to hand out (D-1, D-2, never reused).
    void (
      draft
        ? runCommand('issues.newDraftKey', undefined)
        : Promise.resolve(null)
    )
      .then((drafted) => {
        const key = drafted ?? newIssueKey();
        return create
          .run({
            key,
            projectKey,
            type,
            summary,
            description: isEmptyAdf(adf) ? null : adf,
            assignToMe,
            epicKey,
          })
          .then(() => key);
      })
      .then((key) => void runCommand('issue.open', { key }));
  };

  return (
    <NewIssuePresenter
      project={{
        label: 'Project',
        value: projectKey ?? 'Project',
        open: projectMenu.open,
        buttonRef: projectMenu.buttonRef,
        onOpen: () =>
          void projectMenu.show(
            (options?.projects ?? []).map((key) => ({
              label: key,
              checked: key === projectKey,
              run: () => setProjectKey(key),
            })),
          ),
      }}
      type={{
        label: 'Type',
        value: type?.name ?? 'Type',
        open: typeMenu.open,
        buttonRef: typeMenu.buttonRef,
        onOpen: () =>
          void typeMenu.show(
            (options?.types ?? []).map((t) => ({
              label: t.name,
              checked: t.id === typeId,
              run: () => setTypeId(t.id),
            })),
          ),
      }}
      epic={
        options && options.epics.length > 0
          ? {
              label: 'Epic',
              value: epic?.summary ?? 'No epic',
              open: epicMenu.open,
              buttonRef: epicMenu.buttonRef,
              onOpen: () =>
                void epicMenu.show([
                  ...options.epics.map((e) =>
                    issueMenuEntry(
                      { ...e, type: 'Epic' },
                      () => setEpicKey(e.key),
                      e.key === epicKey,
                    ),
                  ),
                  { separator: true },
                  {
                    label: 'No Epic',
                    checked: !epicKey,
                    run: () => setEpicKey(null),
                  },
                ]),
            }
          : undefined
      }
      summary={summary}
      description={
        <RichTextEditor
          label="Description"
          initial={description}
          placeholder="Description (optional). Type @ to mention someone."
          onChange={setDescription}
          onSubmit={() => submit()}
          {...mentions}
        />
      }
      assignToMe={assignToMe}
      error={error}
      createShortcut={bindingLabel('Mod+Enter', platform)}
      draftShortcut={bindingLabel('Mod+Shift+Enter', platform)}
      canCreate={canCreate}
      onSummary={(next) => {
        setError(undefined);
        setSummary(next);
      }}
      onAssignToMe={setAssignToMe}
      onCreate={() => submit()}
      onDraft={() => submit(true)}
      onCancel={onClose}
    />
  );
}
