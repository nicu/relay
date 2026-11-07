// What the issue filter bar's menu shows beside its values.

import { createElement } from 'react';
import type { FilterChoice } from '../../shared/issue-filters';
import { issueTypeKind, priorityLevel } from '../../shared/workflow';
import { Avatar, IssueTypeIcon, StatusIcon } from '../primitives';
import { dot } from './fieldMenus/fieldMenu';

/** A choice's mark in its menu: its status, type, priority, face or epic's colour. */
export function filterChoiceLead(choice: FilterChoice) {
  if (choice.status) return createElement(StatusIcon, { kind: choice.status });
  if (choice.epic) return dot({ epic: choice.epic });
  if (choice.type) {
    return createElement(IssueTypeIcon, {
      kind: issueTypeKind(choice.type),
      label: choice.type,
    });
  }
  if (choice.person) {
    return createElement(Avatar, {
      name: choice.person.name,
      src: choice.person.avatarUrl,
      size: 'xs',
    });
  }
  const level = choice.priority && priorityLevel(choice.priority);
  if (level) return dot({ priority: level });
  return undefined;
}
