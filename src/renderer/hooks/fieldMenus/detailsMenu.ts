import { createElement, type ReactNode } from 'react';
import {
  DAY_FIELD,
  LABELS_FIELD,
  listValue,
  personValue,
  POINTS_FIELD,
  pointsValue,
} from '../../../shared/field-choices';
import { epicTone, issueTypeKind } from '../../../shared/workflow';
import { readIssueFields } from '../../data/useIssueDetails';
import { IssueTypeIcon } from '../../primitives';
import type { MenuEntry } from '../useContextMenu';
import { icon, nothing, sub, type FieldMenu } from './fieldMenu';

/** The menus a row of Details opens. */
interface DetailMenus {
  people: (key: string, role: 'reporter') => Promise<FieldMenu | null>;
  epic: (key: string) => Promise<FieldMenu | null>;
  sprint: (key: string) => Promise<FieldMenu | null>;
  fixVersions: (key: string) => Promise<FieldMenu | null>;
  points: (key: string) => Promise<FieldMenu | null>;
  labels: (key: string) => Promise<FieldMenu | null>;
  date: (
    key: string,
    field: 'duedate' | 'startDate',
  ) => Promise<FieldMenu | null>;
}

/** A field that only shows (the type). */
const value = (label: string, lead: ReactNode, meta: string): MenuEntry => ({
  label,
  lead,
  meta,
  enabled: false,
  run: nothing,
});

/**
 * The fields an issue's labels leave out, as its Details lists them, each
 * with its value, each changed in the submenu beside its row (points, labels
 * and dates on a field); the type only shows. The epic, while it has none
 * (its chip shows one it has), where the site offers epics.
 */
export async function detailsMenu(
  key: string,
  menus: DetailMenus,
  /** Whether its screen has the field: one it lacks only shows its value. */
  can: (field: string) => boolean = () => true,
): Promise<FieldMenu | null> {
  const details = await readIssueFields(key);
  if (!details) return null;
  // A field its screen lacks only shows, as the type does.
  const field = (id: string, entry: MenuEntry): MenuEntry =>
    can(id) || !('label' in entry)
      ? entry
      : value(entry.label, entry.lead, entry.meta ?? '');
  const kind = issueTypeKind(details.issue.type);
  const { points } = details;
  return {
    entries: [
      { header: key },
      field(
        'reporter',
        sub(
          'Reporter',
          'person',
          () => menus.people(key, 'reporter'),
          personValue(details.reporter, 'None'),
        ),
      ),
      value(
        'Type',
        createElement(IssueTypeIcon, {
          kind,
          label: details.issue.type,
          tone: kind === 'epic' ? epicTone(key) : undefined,
        }),
        details.issue.type,
      ),
      ...(!details.issue.epic &&
      kind !== 'epic' &&
      details.epicChoices.length > 0
        ? [
            field(
              'epic',
              sub('Epic', 'branch', () => menus.epic(key), 'None'),
            ),
          ]
        : []),
      ...(details.sprint || details.canSprint
        ? [
            field(
              'sprint',
              sub(
                'Sprint',
                'clock',
                () => menus.sprint(key),
                details.sprint ?? 'Backlog',
              ),
            ),
          ]
        : []),
      field(
        'fixVersions',
        sub(
          'Fix versions',
          'release',
          () => menus.fixVersions(key),
          listValue(details.fixVersions),
        ),
      ),
      ...(points
        ? [
            field(
              'points',
              sub(
                'Points',
                'diamond-hollow',
                () => menus.points(key),
                pointsValue(points),
                POINTS_FIELD,
              ),
            ),
          ]
        : details.estimate
          ? [value('Estimate', icon('clock'), details.estimate)]
          : []),
      field(
        'labels',
        sub(
          'Labels',
          'list',
          () => menus.labels(key),
          listValue(details.labels),
          LABELS_FIELD,
        ),
      ),
      ...(details.hasStartDate || details.startDate
        ? [
            details.hasStartDate
              ? field(
                  'startDate',
                  sub(
                    'Start',
                    'calendar',
                    () => menus.date(key, 'startDate'),
                    details.startDate ?? 'None',
                    DAY_FIELD,
                  ),
                )
              : value('Start', icon('calendar'), details.startDate ?? 'None'),
          ]
        : []),
      field(
        'duedate',
        sub(
          'Due',
          'calendar',
          () => menus.date(key, 'duedate'),
          details.dueDate ?? 'None',
          DAY_FIELD,
        ),
      ),
    ],
    options: { label: `Fields of ${key}` },
  };
}
