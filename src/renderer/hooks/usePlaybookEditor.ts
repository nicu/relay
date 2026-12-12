import { statusKind } from '../../shared/workflow';
import { statusLead } from '../view-models/menuLeads';
import { useRef, type MouseEvent } from 'react';
import type {
  Playbook,
  PlaybookAction,
  PlaybookStep,
} from '../../shared/playbooks';
import { useMutation } from '../data/useMutation';
import { useSkills } from '../data/useSkills';
import {
  CONDITIONS,
  newAction,
  newStep,
  OPTIONAL,
  STEP_KINDS,
  stepValues,
} from '../view-models/playbooksPage';
import { useCommandHandler } from './useCommands';
import { useContextMenu } from './useContextMenu';
import { useDragReorder } from './useDragReorder';
import { useFocusRequest } from './useFocusRequest';
import { useLocalUndo } from './useLocalUndo';
import {
  clearPlaybookDraft,
  editPlaybookDraft,
  playbookDraft,
  playbookDraftOf,
  stepPlaybookDraft,
  usePlaybookDrafts,
} from './usePlaybookDrafts';
import { useRuleStatusChoices } from './useRuleStatusChoices';
import { useSavedFlash } from './useSavedFlash';
import { useStore } from './useStore';

/**
 * The open playbook's draft, like `useSkillEditor`: edits stay unsaved
 * until Save (⌘S `automation.save { kind: 'playbook' }`); Restore drops them; ⌘Z steps the
 * edits first. Its steps change through menus: what each does, its value,
 * when it runs, whether it's optional; a comment's text inline.
 */
export function usePlaybookEditor(playbook: Playbook, focusEditor: number) {
  const save = useMutation('playbookSave');
  const { saved, flash } = useSavedFlash();
  const openMenu = useContextMenu();
  const playbooks = useStore('playbooks');
  const skills = (useSkills().data ?? []).filter(
    (skill) => skill.scope === 'issue',
  );
  const statusChoices = useRuleStatusChoices().choices;
  const statuses = statusChoices.map((choice) => choice.name);
  // A Move to step's statuses wear their icons.
  const statusMark = (name: string) => {
    const choice = statusChoices.find((one) => one.name === name);
    return choice ? statusLead(statusKind({ id: '', ...choice })) : undefined;
  };

  usePlaybookDrafts();
  const id = playbook.id;
  const unsaved = playbookDraft(playbook);
  const draft = unsaved ?? playbook;
  const draftRef = useRef(draft);
  draftRef.current = draft;

  /** An edit: one undo step, or with `typing` one per run of keystrokes. */
  const update = (change: Partial<Playbook>, typing = false) =>
    editPlaybookDraft(id, { ...draftRef.current, ...change }, typing);
  const updateStep = (
    stepId: string,
    change: (step: PlaybookStep) => PlaybookStep,
    typing = false,
  ) =>
    update(
      {
        steps: draftRef.current.steps.map((step) =>
          step.id === stepId ? change(step) : step,
        ),
      },
      typing,
    );

  useLocalUndo((which) => stepPlaybookDraft(id, which));
  const saveDraft = () => {
    if (!unsaved) return;
    void save.run({ playbook: unsaved }).then((error) => {
      if (error) return;
      // An edit made while saving stays a draft.
      if (playbookDraftOf(id) === unsaved) clearPlaybookDraft(id);
      flash();
    });
  };
  const restore = () => clearPlaybookDraft(id);
  useCommandHandler('automation.save', saveDraft, true, false, 'playbook');
  useCommandHandler('automation.restore', restore, true, false, 'playbook');

  const facts = { statuses, skills, playbooks: [...playbooks] };
  const at = (event: MouseEvent<HTMLElement>) => event.currentTarget;

  /** + Add step: what it does. */
  const addStep = (event: MouseEvent<HTMLElement>) =>
    void openMenu(
      STEP_KINDS.map((kind) => ({
        label: kind.label,
        run: () =>
          update({
            steps: [
              ...draftRef.current.steps,
              newStep(newAction(kind.kind, facts)),
            ],
          }),
      })),
      at(event),
      { label: 'Add step' },
    );

  /** A step's kind: what it does instead. */
  const changeKind = (stepId: string, event: MouseEvent<HTMLElement>) =>
    void openMenu(
      STEP_KINDS.map((kind) => ({
        label: kind.label,
        checked:
          draftRef.current.steps.find((step) => step.id === stepId)?.action
            .kind === kind.kind,
        run: () =>
          updateStep(stepId, (step) => ({
            ...step,
            action: newAction(kind.kind, facts),
          })),
      })),
      at(event),
      { label: 'What it does' },
    );

  /** A step's value, when it runs, and whether it's optional. */
  const openStep = (stepId: string, event: MouseEvent<HTMLElement>) => {
    const step = draftRef.current.steps.find((one) => one.id === stepId);
    if (!step) return;
    const values = stepValues(step.action, { ...facts, self: id });
    const set = (action: PlaybookAction) =>
      updateStep(stepId, (one) => ({ ...one, action }));
    void openMenu(
      [
        ...values.map((value) => ({
          label: value.label,
          lead:
            step.action.kind === 'move' ? statusMark(value.label) : undefined,
          checked: value.checked,
          run: () => set(value.action),
        })),
        ...(values.length > 0 ? [{ separator: true as const }] : []),
        {
          label: 'When it runs',
          run: () => undefined,
          submenu: () =>
            CONDITIONS.map((condition) => ({
              label: condition.label,
              checked: step.when?.kind === condition.when,
              run: () =>
                updateStep(stepId, (one) => {
                  const { when: _old, ...rest } = one;
                  return condition.when
                    ? { ...rest, when: { kind: condition.when } }
                    : rest;
                }),
            })),
        },
        {
          label: 'In the run dialog',
          run: () => undefined,
          submenu: () =>
            OPTIONAL.map((option) => ({
              label: option.label,
              checked:
                !!step.optional === option.optional &&
                (!option.optional || (step.on !== false) === option.on),
              run: () =>
                updateStep(stepId, (one) => ({
                  ...one,
                  optional: option.optional,
                  ...(option.optional ? { on: option.on } : { on: undefined }),
                })),
            })),
        },
      ],
      at(event),
      { label: 'Step' },
    );
  };

  const removeStep = (stepId: string) =>
    update({
      steps: draftRef.current.steps.filter((step) => step.id !== stepId),
    });

  const setText = (stepId: string, text: string) =>
    updateStep(
      stepId,
      (step) =>
        step.action.kind === 'comment'
          ? { ...step, action: { ...step.action, text } }
          : step,
      true,
    );

  const reorder = useDragReorder(
    draft.steps.map((step) => step.id),
    (ids) =>
      update({
        steps: ids.flatMap(
          (stepId) =>
            draftRef.current.steps.find((step) => step.id === stepId) ?? [],
        ),
      }),
    { after: false },
  );

  // ↵ in the list or a new playbook: the name takes focus, once per request.
  const nameRef = useFocusRequest('playbook', focusEditor);

  return {
    draft,
    unsaved: !!unsaved,
    saved,
    update,
    saveDraft,
    restore,
    nameRef,
    addStep,
    changeKind,
    openStep,
    removeStep,
    setText,
    stepDrag: reorder.rowProps,
  };
}
