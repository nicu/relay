import { useEffect, useRef, useState } from 'react';
import type { Person } from '../../shared/data/models';
import { LABELS_FIELD, typedLabels } from '../../shared/field-choices';
import { bindingLabel } from '../../shared/keymap';
import { defaultIssueType, newIssueKey } from '../../shared/new-issue';
import {
  adfToEditor,
  editorToAdf,
  isEmptyAdf,
  type RichNode,
} from '../../shared/rich-text';
import { useMutation } from '../data/useMutation';
import { runCommand } from '../hooks/useCommands';
import { useMenuButton, type MenuEntry } from '../hooks/useContextMenu';
import { note } from '../hooks/fieldMenus/fieldMenu';
import { issueMenuEntry } from '../hooks/useIssueCandidates';
import { useMentions } from '../hooks/useMentions';
import { usePeopleMenu } from '../hooks/usePeopleMenu';
import { usePlatform } from '../hooks/usePlatform';
import { useStore } from '../hooks/useStore';
import { issueTypeKind, priorityLevel } from '../../shared/workflow';
import {
  dotLead,
  iconLead,
  personLead,
  typeLead,
} from '../view-models/menuLeads';
import { NewIssuePresenter } from '../presenters/NewIssuePresenter';
import { RichTextEditor } from '../primitives';
import type { NewIssueRequest } from '../view-models/dialogRequests';

interface Options {
  projects: string[];
  projectKey: string | null;
  types: { id: string; name: string }[];
  epics: { key: string; summary: string }[];
  defaultAssignee: Person | null;
  versions: { id: string; name: string }[];
}

/** Whoever Jira gives the project's new issues to, someone, or nobody. */
type AssigneeChoice = 'automatic' | Person | null;

/**
 * New issue (`issues.create`, ⌘N): created at once under a temporary key,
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
  const [assignee, setAssignee] = useState<AssigneeChoice>('automatic');
  const [priority, setPriority] = useState<{ id: string; name: string } | null>(
    null,
  );
  const [labels, setLabels] = useState<string[]>([]);
  const [versionIds, setVersionIds] = useState<string[]>([]);
  const [error, setError] = useState<string | undefined>();
  const projectMenu = useMenuButton();
  const typeMenu = useMenuButton();
  const epicMenu = useMenuButton();
  const assigneeMenu = useMenuButton();
  const priorityMenu = useMenuButton();
  const labelsMenu = useMenuButton();
  const releaseMenu = useMenuButton();
  const peopleMenu = usePeopleMenu();
  const connection = useStore('jira.connection');
  const me = connection?.status === 'connected' ? connection.account : null;
  // The checklists' rows read what's picked now, while their menu is open.
  const picked = useRef({ labels, versionIds });
  picked.current = { labels, versionIds };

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
          : (defaultIssueType(next.types, request.type)?.id ?? null),
      );
      setEpicKey((was) =>
        was && next.epics.some((epic) => epic.key === was) ? was : null,
      );
      // Versions are the project's own.
      setVersionIds((was) =>
        was.filter((id) => next.versions.some((v) => v.id === id)),
      );
    });
    return () => {
      current = false;
    };
  }, [projectKey, request.type]);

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
            assignee,
            epicKey,
            ...(priority ? { priorityId: priority.id } : {}),
            ...(labels.length > 0 ? { labels } : {}),
            ...(versionIds.length > 0 ? { fixVersionIds: versionIds } : {}),
          })
          .then(() => key);
      })
      .then((key) => void runCommand('issues.open', { key }));
  };

  const defaultName = options?.defaultAssignee?.name;
  const automaticLabel = defaultName
    ? `Automatic · ${defaultName}`
    : 'Automatic';
  const personLabel = (person: { id: string; name: string }) =>
    person.id === me?.id ? `${person.name} (you)` : person.name;
  const assigneeValue =
    assignee === 'automatic'
      ? automaticLabel
      : assignee === null
        ? 'Unassigned'
        : personLabel(assignee);
  // Each pick's value drawn as rows and menus draw it.
  const assigneeLead =
    assignee === 'automatic'
      ? personLead(options?.defaultAssignee ?? { name: 'Automatic' }, {
          size: 'xs',
          empty: !options?.defaultAssignee,
        })
      : assignee === null
        ? personLead({ name: 'Unassigned' }, { size: 'xs', empty: true })
        : personLead(assignee, { size: 'xs' });
  const typeOf = (t: { name: string }) =>
    typeLead(issueTypeKind(t.name), t.name);
  const priorityDot = (name: string) => {
    const level = priorityLevel(name);
    return level ? dotLead({ priority: level }) : undefined;
  };
  const openAssignee = async () => {
    const people = await peopleMenu({
      label: 'Assign the new issue to',
      current: assignee === 'automatic' ? undefined : (assignee?.id ?? null),
      nobody: 'Unassigned',
      pick: setAssignee,
    });
    void assigneeMenu.show(
      [
        {
          label: automaticLabel,
          meta: 'Jira decides',
          lead: personLead(options?.defaultAssignee ?? { name: 'Automatic' }, {
            empty: !options?.defaultAssignee,
          }),
          checked: assignee === 'automatic',
          run: () => setAssignee('automatic'),
        },
        { separator: true },
        ...people.entries,
      ],
      people.options,
    );
  };
  const openPriority = async () => {
    const choices = (await runCommand('issues.priorities', undefined)) ?? [];
    void priorityMenu.show(
      [
        ...choices.map((choice) => {
          return {
            label: choice.name,
            lead: priorityDot(choice.name),
            checked: choice.id === priority?.id,
            run: () => setPriority(choice),
          };
        }),
        { separator: true },
        {
          label: 'Jira’s default',
          checked: priority === null,
          run: () => setPriority(null),
        },
      ],
      { label: 'Priority of the new issue' },
    );
  };
  const toggleLabel = (label: string) =>
    setLabels((was) =>
      was.includes(label)
        ? was.filter((one) => one !== label)
        : [...was, label],
    );
  const labelRows = (): MenuEntry[] =>
    picked.current.labels.length > 0
      ? picked.current.labels.map((label) => ({
          label,
          checked: true,
          toggle: () => toggleLabel(label),
          run: () => toggleLabel(label),
        }))
      : [note('No labels: type one to add it')];
  const openLabels = () =>
    void labelsMenu.show(labelRows(), {
      label: 'Labels of the new issue',
      field: LABELS_FIELD,
      find: async (query) => {
        const added = typedLabels(query, picked.current.labels);
        return added.length > 0
          ? [
              {
                label: `Add ${added.join(', ')}`,
                run: () => setLabels((was) => [...was, ...added]),
              },
            ]
          : [note('It has that label')];
      },
      live: async () => labelRows(),
    });
  const toggleVersion = (id: string) =>
    setVersionIds((was) =>
      was.includes(id) ? was.filter((one) => one !== id) : [...was, id],
    );
  const versionRows = () =>
    (options?.versions ?? []).map((version) => ({
      label: version.name,
      lead: iconLead('release'),
      checked: picked.current.versionIds.includes(version.id),
      toggle: () => toggleVersion(version.id),
      run: () => toggleVersion(version.id),
    }));
  const versionNames = (options?.versions ?? [])
    .filter((version) => versionIds.includes(version.id))
    .map((version) => version.name);

  return (
    <NewIssuePresenter
      project={{
        label: 'Project',
        value: projectKey ?? 'Project',
        lead: 'board',
        open: projectMenu.open,
        buttonRef: projectMenu.buttonRef,
        onOpen: () =>
          void projectMenu.show(
            (options?.projects ?? []).map((key) => ({
              label: key,
              lead: iconLead('board'),
              checked: key === projectKey,
              run: () => setProjectKey(key),
            })),
          ),
      }}
      type={{
        label: 'Type',
        value: type?.name ?? 'Type',
        lead: type ? typeOf(type) : undefined,
        open: typeMenu.open,
        buttonRef: typeMenu.buttonRef,
        onOpen: () =>
          void typeMenu.show(
            (options?.types ?? []).map((t) => ({
              label: t.name,
              lead: typeOf(t),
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
              lead: epic ? typeLead('epic', 'Epic', epic.key) : undefined,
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
                    label: 'No epic',
                    checked: !epicKey,
                    run: () => setEpicKey(null),
                  },
                ]),
            }
          : undefined
      }
      assignee={{
        label: 'Assignee',
        value: assigneeValue,
        lead: assigneeLead,
        open: assigneeMenu.open,
        buttonRef: assigneeMenu.buttonRef,
        onOpen: () => void openAssignee(),
      }}
      priority={{
        label: 'Priority',
        value: priority?.name ?? 'Priority',
        lead: priority ? priorityDot(priority.name) : undefined,
        open: priorityMenu.open,
        buttonRef: priorityMenu.buttonRef,
        onOpen: () => void openPriority(),
      }}
      labels={{
        label: 'Labels',
        value: labels.length > 0 ? labels.join(', ') : 'Labels',
        open: labelsMenu.open,
        buttonRef: labelsMenu.buttonRef,
        onOpen: openLabels,
      }}
      release={
        options && options.versions.length > 0
          ? {
              label: 'Release',
              lead: 'release',
              value:
                versionNames.length > 0 ? versionNames.join(', ') : 'Release',
              open: releaseMenu.open,
              buttonRef: releaseMenu.buttonRef,
              onOpen: () =>
                void releaseMenu.show(versionRows(), {
                  label: 'Release of the new issue',
                  live: async () => versionRows(),
                }),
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
      error={error}
      createShortcut={bindingLabel('Mod+Enter', platform)}
      draftShortcut={bindingLabel('Mod+Shift+Enter', platform)}
      canCreate={canCreate}
      onSummary={(next) => {
        setError(undefined);
        setSummary(next);
      }}
      onCreate={() => submit()}
      onDraft={() => submit(true)}
      onCancel={onClose}
    />
  );
}
