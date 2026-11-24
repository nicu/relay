// The Playbooks page (docs/plans/playbooks.md › Playbooks): its rows, a
// playbook's steps as the editor draws them, and the menus that change a
// step (what it does, when it runs, whether it's optional). Pure.

import type { AgentTarget } from '../../shared/agents';
import { AGENT_TARGETS } from '../../shared/agents';
import {
  actionLabel,
  type Playbook,
  type PlaybookAction,
  type PlaybookCondition,
  type PlaybookStep,
} from '../../shared/playbooks';
import type { PlaybooksImportPreview } from '../../shared/playbooks-file';
import type { IconName, RuleActionTone } from '../primitives';
import type { ImportChecklistRowView } from './skillsPage';
import { plural } from '../../shared/format';

export const newPlaybookId = () => `playbook-${crypto.randomUUID()}`;
const newStepId = () => `s-${crypto.randomUUID().slice(0, 8)}`;

/** A new playbook: a name to give it, no steps yet. */
export const blankPlaybook = (): Playbook => ({
  id: newPlaybookId(),
  name: 'New playbook',
  steps: [],
});

/** A copy of a playbook under a new id, its name saying so. */
export const duplicatedPlaybook = (playbook: Playbook): Playbook => ({
  ...structuredClone(playbook),
  id: newPlaybookId(),
  name: `${playbook.name} copy`,
});

/** An import's rows for its checklist (`importChecklistView`). */
export const playbookImportRows = (
  preview: PlaybooksImportPreview,
  chosen: ReadonlySet<string>,
): ImportChecklistRowView[] =>
  preview.entries.map((entry) => ({
    id: entry.playbook.id,
    name: entry.playbook.name,
    state: entry.state,
    checked: chosen.has(entry.playbook.id),
  }));

/** What a step can do, in the order its menu offers them. */
export const STEP_KINDS: {
  kind: PlaybookAction['kind'];
  label: string;
  icon: IconName;
  tone: RuleActionTone;
}[] = [
  { kind: 'move', label: 'Move to', icon: 'status-change', tone: 'jira' },
  { kind: 'assignToMe', label: 'Assign to me', icon: 'person', tone: 'jira' },
  { kind: 'comment', label: 'Comment', icon: 'comment', tone: 'jira' },
  { kind: 'startTimer', label: 'Start timer', icon: 'play', tone: 'flow' },
  { kind: 'stopTimer', label: 'Stop timer', icon: 'stop', tone: 'flow' },
  {
    kind: 'askAssistant',
    label: 'Ask the Assistant',
    icon: 'sparkle',
    tone: 'agent',
  },
  { kind: 'openIn', label: 'Open in', icon: 'external', tone: 'agent' },
  { kind: 'playbook', label: 'Run playbook', icon: 'play', tone: 'notify' },
];

const kindOf = (kind: PlaybookAction['kind']) =>
  STEP_KINDS.find((one) => one.kind === kind) ?? STEP_KINDS[0];

/** A step of `kind`, its value the first that fits until picked. */
export function newAction(
  kind: PlaybookAction['kind'],
  facts: {
    statuses: string[];
    skills: { id: string; name: string }[];
    playbooks: Playbook[];
  },
): PlaybookAction {
  switch (kind) {
    case 'move':
      return { kind, status: facts.statuses[0] ?? 'In Progress' };
    case 'comment':
      return { kind, text: '' };
    case 'askAssistant':
      return {
        kind,
        skillId: facts.skills[0]?.id ?? '',
        skillName: facts.skills[0]?.name ?? 'a skill',
      };
    case 'openIn':
      return {
        kind,
        target: AGENT_TARGETS[0].target,
        targetName: AGENT_TARGETS[0].label,
      };
    case 'playbook':
      return { kind, id: facts.playbooks[0]?.id ?? '' };
    default:
      return { kind };
  }
}

export const newStep = (action: PlaybookAction): PlaybookStep => ({
  id: newStepId(),
  action,
});

/** When a step runs, as its menu and summary say it. */
export const CONDITIONS: { when?: PlaybookCondition['kind']; label: string }[] =
  [
    { label: 'Always' },
    { when: 'unassigned', label: 'When unassigned' },
    { when: 'assignedToMe', label: 'When assigned to me' },
    { when: 'timerRunning', label: 'When its timer runs' },
    { when: 'timerStopped', label: 'When its timer is stopped' },
  ];

/** Whether a step is a tick in the run dialog, and how it starts. */
export const OPTIONAL: { optional: boolean; on?: boolean; label: string }[] = [
  { optional: false, label: 'Always runs' },
  { optional: true, on: true, label: 'Optional, ticked' },
  { optional: true, on: false, label: 'Optional, unticked' },
];

/** A step as a row of the editor: `[icon] Move to ⌄ | Construction · optional ×`. */
export interface PlaybookStepView {
  id: string;
  icon: IconName;
  tone: RuleActionTone;
  label: string;
  summary: string;
  /** A comment's text, edited under its row. */
  text?: string;
}

export function stepView(
  step: PlaybookStep,
  playbooks: readonly Playbook[],
): PlaybookStepView {
  const kind = kindOf(step.action.kind);
  const value = (() => {
    const action = step.action;
    switch (action.kind) {
      case 'move':
        return action.status;
      case 'askAssistant':
        return action.skillName;
      case 'openIn':
        return action.targetName;
      case 'playbook':
        return (
          playbooks.find((one) => one.id === action.id)?.name ??
          'Pick a playbook'
        );
      case 'comment':
        return action.text.trim() ? 'Its text, below' : 'Write its text below';
      default:
        return actionLabel(action);
    }
  })();
  const when = CONDITIONS.find((one) => one.when === step.when?.kind);
  const optional = step.optional
    ? step.on === false
      ? 'optional, unticked'
      : 'optional'
    : '';
  return {
    id: step.id,
    icon: kind.icon,
    tone: kind.tone,
    label: kind.label,
    summary: [value, step.when && when?.label.toLowerCase(), optional]
      .filter(Boolean)
      .join(' · '),
    ...(step.action.kind === 'comment' ? { text: step.action.text } : {}),
  };
}

/** A playbook as a row of the list: its name, how many steps, what it does. */
export function playbookRowView(playbook: Playbook) {
  return {
    name: playbook.name,
    detail:
      playbook.description ||
      playbook.steps
        .slice(0, 3)
        .map((step) => kindOf(step.action.kind).label)
        .join(', ') ||
      'No steps yet',
    steps: `${plural(playbook.steps.length, 'step')}`,
  };
}

/** The values a step of its kind can take, for its menu. */
export function stepValues(
  action: PlaybookAction,
  facts: {
    statuses: string[];
    skills: { id: string; name: string }[];
    playbooks: Playbook[];
    self: string;
  },
): { label: string; checked: boolean; action: PlaybookAction }[] {
  switch (action.kind) {
    case 'move':
      return facts.statuses.map((status) => ({
        label: status,
        checked: status === action.status,
        action: { ...action, status },
      }));
    case 'askAssistant':
      return facts.skills.map((skill) => ({
        label: skill.name,
        checked: skill.id === action.skillId,
        action: { ...action, skillId: skill.id, skillName: skill.name },
      }));
    case 'openIn':
      return AGENT_TARGETS.map((target) => ({
        label: target.label,
        checked: target.target === action.target,
        action: {
          ...action,
          target: target.target as AgentTarget,
          targetName: target.label,
        },
      }));
    case 'playbook':
      return facts.playbooks
        .filter((one) => one.id !== facts.self)
        .map((one) => ({
          label: one.name,
          checked: one.id === action.id,
          action: { ...action, id: one.id },
        }));
    default:
      return [];
  }
}
