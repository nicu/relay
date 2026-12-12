// What leads a menu's row (a `MenuEntry`'s `lead`): a status, a type, a
// face, a dot or an icon, drawn by its primitive. Every menu builds its
// leads here, so a status reads the same in each.

import { createElement } from 'react';
import type { SourceTone } from '../../shared/activity';
import type { Face } from '../../shared/data/models';
import type { FilterChoice } from '../../shared/issue-filters';
import {
  epicTone,
  issueTypeKind,
  priorityLevel,
  type IssueTypeKind,
  type StatusKind,
} from '../../shared/workflow';
import type { ReleasePlace } from '../../shared/release-lanes';
import {
  Avatar,
  Dot,
  Icon,
  IssueTypeIcon,
  PropDotMark,
  SourceIcon,
  ReleaseIcon,
  StatusIcon,
  type IconName,
  type PropDot,
} from '../primitives';

/** A field's dot: a priority's, an epic's colour, a plain one. */
export const dotLead = (of: PropDot) => createElement(PropDotMark, { dot: of });

/** An icon, menu-sized (`md` where a row is a page's: Recently viewed). */
export const iconLead = (name: IconName, size: 'sm' | 'md' = 'sm') =>
  createElement(Icon, { name, size });

/** A status, as its icon. */
export const statusLead = (kind: StatusKind) =>
  createElement(StatusIcon, { kind });

/** An issue type's icon; an epic's in its colour when its key is given. */
export const typeLead = (kind: IssueTypeKind, label: string, key?: string) =>
  createElement(IssueTypeIcon, {
    kind,
    label,
    tone: kind === 'epic' && key ? epicTone(key) : undefined,
  });

/** A person's face; `empty` for nobody (Unassigned), the same size. */
export const personLead = (
  person: Partial<Face> & { name: string },
  { size = 'sm', empty }: { size?: 'xs' | 'sm'; empty?: boolean } = {},
) =>
  createElement(Avatar, {
    name: person.name,
    src: person.avatarUrl,
    size,
    empty,
  });

/** Where a signal came from (a commit's repository's tone). */
export const sourceLead = (name: IconName, tone: SourceTone) =>
  createElement(SourceIcon, { name, tone });

/** A release's place in time, as the Releases page's groups mark it. */
export const releaseLead = (place: ReleasePlace) =>
  createElement(ReleaseIcon, { place });

/** A filter choice's mark: its status, type, priority, face or epic's colour. */
export function filterChoiceLead(choice: FilterChoice) {
  // Its standing's mark, as its group heading says: progress is its count.
  if (choice.release) return releaseLead(choice.release.place);
  if (choice.releaseMark) return releaseLead(choice.releaseMark);
  if (choice.releaseMark === null) return createElement(Dot, { tone: 'muted' });
  if (choice.status) return statusLead(choice.status);
  if (choice.epic) return dotLead({ epic: choice.epic });
  if (choice.type) return typeLead(issueTypeKind(choice.type), choice.type);
  if (choice.person) return personLead(choice.person, { size: 'xs' });
  if (choice.project) return iconLead('board');
  const level = choice.priority && priorityLevel(choice.priority);
  if (level) return dotLead({ priority: level });
  return undefined;
}

/** A Jira field's value as it's drawn elsewhere: a priority's dot, a release's icon. */
export function moveOptionLead(fieldId: string, name: string) {
  if (fieldId === 'priority') {
    const level = priorityLevel(name);
    return level ? dotLead({ priority: level }) : undefined;
  }
  if (fieldId === 'fixVersions' || fieldId === 'versions')
    return iconLead('release');
  return undefined;
}
