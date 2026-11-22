// Field edits, for the outbox (sync/outbox.ts): values in the app's shapes
// (Markdown, `{ id, name }`), turned into Jira's here and read back the same
// way for the conflict check.

import { isApiError } from 'jira.js';
import type { AdfDoc } from '../../shared/rich-text';
import { adfMarkdown } from '../../shared/adf';
import type { JiraClient } from './client';
import { markdownAdf } from '../../shared/markdown-adf';
import { isSprintList, openSprintOf, type SprintRef } from './sprints';
import { isEqual } from '../../shared/equal';
import {
  compareVersions,
  releaseLine,
  releaseVersion,
} from '../../shared/release-names';

/** A priority as the app keeps it. */
export interface PriorityRef {
  id: string;
  name: string;
}

/** An epic (the `parent` field of a story, task or bug). */
export interface EpicRef {
  key: string;
  summary: string;
}

/** A person in a people field (the reporter). */
export interface PersonRef {
  accountId: string;
  name: string;
  avatarUrl?: string;
}

/** A project version (a fix version). */
export interface VersionRef {
  versionId: string;
  name: string;
  /** `YYYY-MM-DD`, when Jira has one (release readiness, the handover). */
  releaseDate?: string;
}

/**
 * A field's value as the app keeps it: text (summary, the description as
 * Markdown), labels, a day (`YYYY-MM-DD`), a priority, a number (story
 * points), an epic, a sprint (the site's sprint field), a person, fix
 * versions, or nothing.
 */
export type FieldValue =
  | string
  | string[]
  | number
  | PriorityRef
  | EpicRef
  | SprintRef
  | PersonRef
  | VersionRef[]
  | AdfDoc
  | null;

const isPerson = (value: FieldValue): value is PersonRef =>
  !!value && typeof value === 'object' && 'accountId' in value;

const versionsOf = (value: FieldValue): VersionRef[] =>
  Array.isArray(value)
    ? value.filter(
        (item): item is VersionRef =>
          typeof item === 'object' && 'versionId' in item,
      )
    : [];

/** True for rich text (Jira's ADF): the description, a Paragraph field. */
const isAdfDoc = (value: unknown): value is AdfDoc =>
  !!value &&
  typeof value === 'object' &&
  (value as { type?: unknown }).type === 'doc';

/** True for a sprint field's value (any field id: the site's own). */
export const isSprintValue = (value: FieldValue): value is SprintRef =>
  !!value && typeof value === 'object' && 'sprintId' in value;

/** The value as Jira takes it in `PUT /issue/{key}` `fields` (and `POST /issue`'s). */
export function toJira(field: string, value: FieldValue): unknown {
  if (field === 'description') {
    if (value && typeof value === 'object' && 'type' in value) return value;
    return typeof value === 'string' && value.trim()
      ? markdownAdf(value)
      : null;
  }
  if (isSprintValue(value)) return value.sprintId;
  if (field === 'reporter')
    return isPerson(value) ? { accountId: value.accountId } : null;
  if (field === 'fixVersions')
    return versionsOf(value).map((v) => ({ id: v.versionId }));
  if (field === 'priority') {
    return value && typeof value === 'object' && 'id' in value
      ? { id: value.id }
      : null;
  }
  if (field === 'parent') {
    return value && typeof value === 'object' && 'key' in value
      ? { key: value.key }
      : null;
  }
  return value;
}

/** Jira's value, in the app's shape. */
export function fromJira(field: string, value: unknown): FieldValue {
  if (value === null || value === undefined) return null;
  // The description as Jira has it (ADF); a v2 plain string as one paragraph.
  if (field === 'description') {
    return typeof value === 'string' ? markdownAdf(value) : (value as AdfDoc);
  }
  // A rich-text custom field (Paragraph) answers in ADF too.
  if (isAdfDoc(value)) return value;
  if (field === 'priority') {
    const priority = value as { id?: string; name?: string };
    return priority.id
      ? { id: priority.id, name: priority.name ?? priority.id }
      : null;
  }
  if (field === 'parent') {
    const parent = value as { key?: string; fields?: { summary?: string } };
    return parent.key
      ? { key: parent.key, summary: parent.fields?.summary ?? parent.key }
      : null;
  }
  // The sprint field: its open sprint, or none (the backlog).
  if (isSprintList(value)) {
    return openSprintOf(value) ?? { sprintId: null, name: '' };
  }
  if (field === 'reporter') {
    const person = value as {
      accountId?: string;
      displayName?: string;
      avatarUrls?: Record<string, string>;
    };
    return person.accountId
      ? {
          accountId: person.accountId,
          name: person.displayName ?? person.accountId,
          avatarUrl: person.avatarUrls?.['48x48'],
        }
      : null;
  }
  if (field === 'fixVersions') {
    return (Array.isArray(value) ? value : []).flatMap((item) => {
      const version = item as { id?: string; name?: string };
      return version.id
        ? [{ versionId: version.id, name: version.name ?? version.id }]
        : [];
    });
  }
  if (field === 'labels') {
    return Array.isArray(value)
      ? value.filter((label): label is string => typeof label === 'string')
      : [];
  }
  if (typeof value === 'number' || typeof value === 'string') return value;
  return null;
}

/** Two values of a field are the same (labels in any order, priorities by id). */
export function sameFieldValue(
  field: string,
  a: FieldValue | undefined,
  b: FieldValue | undefined,
) {
  const norm = (value: FieldValue | undefined): unknown => {
    if (value === undefined || value === null || value === '') return null;
    if (isSprintValue(value)) return value.sprintId;
    if (isPerson(value)) return value.accountId;
    if (field === 'fixVersions') {
      const ids = versionsOf(value).map((v) => v.versionId);
      return ids.length ? ids.sort() : null;
    }
    if (Array.isArray(value)) return value.length ? [...value].sort() : null;
    // Rich text compares by what it says (Jira adds ids and attributes).
    if (field === 'description' || isAdfDoc(value))
      return (
        (typeof value === 'string' ? value : adfMarkdown(value)).trim() || null
      );
    if (typeof value === 'object')
      return 'id' in value ? value.id : 'key' in value ? value.key : null;
    return value;
  };
  return isEqual(norm(a), norm(b));
}

/** The field's value in Jira now. */
export async function readField(
  client: JiraClient,
  key: string,
  field: string,
): Promise<FieldValue> {
  const issue = await client.issues.getIssue({
    issueIdOrKey: key,
    fields: [field],
  });
  const fields = (issue.fields ?? {}) as Record<string, unknown>;
  return fromJira(field, fields[field]);
}

export async function editField(
  client: JiraClient,
  key: string,
  field: string,
  value: FieldValue,
): Promise<void> {
  await client.issues.editIssue({
    issueIdOrKey: key,
    fields: { [field]: toJira(field, value) },
  });
}

/**
 * The site's priorities, in Jira's order (for the priority menu): the
 * priority search, else (a sign-in it refuses) Jira's plain list.
 */
export async function fetchPriorities(
  client: JiraClient,
): Promise<PriorityRef[]> {
  const refs = (list: { id?: string; name?: string }[] | undefined) =>
    (list ?? []).flatMap((priority) =>
      priority.id
        ? [{ id: priority.id, name: priority.name ?? priority.id }]
        : [],
    );
  try {
    const page = await client.issuePriorities.searchPriorities({
      maxResults: 100,
    });
    return refs(page.values);
  } catch (error) {
    if (!isApiError(error) || error.status >= 500 || error.status === 429)
      throw error;
    return refs(
      await client.sendRequest<{ id?: string; name?: string }[]>({
        url: '/rest/api/3/priority',
      }),
    );
  }
}

/** How many of a project's released versions are kept: the latest. */
export const RELEASED_KEPT = 2;

/**
 * A project's versions: those not yet released, in Jira's order, and its
 * latest released ones (`RELEASED_KEPT`, the newest first by release date)
 * with, for each line that has an unreleased one, its highest released
 * version: what Current has to be above (`releaseLanes`).
 */
export async function fetchProjectVersions(
  client: JiraClient,
  projectKey: string,
): Promise<{ open: VersionRef[]; released: VersionRef[] }> {
  const versions = await client.projectVersions.getProjectVersions({
    projectIdOrKey: projectKey,
  });
  const ref = (version: (typeof versions)[number]): VersionRef[] =>
    version.id
      ? [
          {
            versionId: version.id,
            name: version.name ?? version.id,
            ...(version.releaseDate && { releaseDate: version.releaseDate }),
          },
        ]
      : [];
  const live = versions.filter((version) => !version.archived);
  const open = live.filter((version) => !version.released).flatMap(ref);
  const released = live
    .filter((version) => version.released)
    .flatMap(ref)
    .sort((a, b) => (b.releaseDate ?? '').localeCompare(a.releaseDate ?? ''));
  const lines = new Set(
    open
      .filter((version) => releaseVersion(version.name))
      .map((version) => releaseLine(version.name)),
  );
  const highest = new Map<string, VersionRef>();
  for (const version of released) {
    if (!releaseVersion(version.name)) continue;
    const line = releaseLine(version.name);
    if (!lines.has(line)) continue;
    const top = highest.get(line);
    if (!top || compareVersions(version.name, top.name) > 0)
      highest.set(line, version);
  }
  const kept = new Set([
    ...released.slice(0, RELEASED_KEPT),
    ...highest.values(),
  ]);
  return { open, released: released.filter((version) => kept.has(version)) };
}
