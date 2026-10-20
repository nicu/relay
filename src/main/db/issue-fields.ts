// Rich-text custom fields as `issue_details` keeps them (`rich_fields`,
// `field_screen`, 0023_issue_fields.sql): parsing, local edits, and the list
// the issue shows (docs/data-layer.md › Rich-text fields).

import type { SyncMarkers } from '../../shared/data/outbox';
import {
  isRichFieldId,
  type IssueRichField,
  type RichFieldId,
  type RichTextField,
} from '../../shared/rich-fields';

/** One field's value: Markdown ('' when empty) and Jira's ADF (null when empty). */
export interface StoredRichValue {
  md: string;
  adf: unknown;
}

/** The `rich_fields` column: values by field id. */
export type StoredRichFields = Record<string, StoredRichValue>;

/** What an issue keeps of its rich-text fields. */
export interface IssueFieldsRow {
  /** The values of the site's rich-text fields as last read, edits applied. */
  values: StoredRichFields;
  /** The fields on its edit screen, in order; null until read. */
  screen: RichTextField[] | null;
}

const parse = (json: string | null | undefined): unknown => {
  try {
    return json ? (JSON.parse(json) as unknown) : null;
  } catch {
    return null;
  }
};

export function parseRichValues(json: string | null | undefined) {
  const parsed = parse(json);
  const values: StoredRichFields = {};
  if (!parsed || typeof parsed !== 'object') return values;
  for (const [id, value] of Object.entries(parsed)) {
    if (!isRichFieldId(id) || !value || typeof value !== 'object') continue;
    const { md, adf } = value as { md?: unknown; adf?: unknown };
    values[id] = { md: typeof md === 'string' ? md : '', adf: adf ?? null };
  }
  return values;
}

export function parseScreen(
  json: string | null | undefined,
): RichTextField[] | null {
  const parsed = parse(json);
  if (!Array.isArray(parsed)) return null;
  return parsed.flatMap((field: { id?: unknown; name?: unknown }) =>
    isRichFieldId(field?.id)
      ? [
          {
            id: field.id,
            name: typeof field.name === 'string' ? field.name : field.id,
          },
        ]
      : [],
  );
}

/**
 * The fields the issue shows, in order: those on its edit screen; before the
 * screen is read, those with a value, named after the site's fields.
 */
export function issueRichFieldsOf(
  stored: IssueFieldsRow,
  siteFields: RichTextField[],
  markers: ReadonlyMap<string, SyncMarkers>,
): IssueRichField[] {
  const fields: RichTextField[] =
    stored.screen ??
    Object.entries(stored.values).flatMap(([id, value]) =>
      isRichFieldId(id) && (value.md.trim() || markers.has(id))
        ? [{ id, name: siteFields.find((f) => f.id === id)?.name ?? id }]
        : [],
    );
  return fields.map((field) => {
    const value = stored.values[field.id];
    const pending = markers.get(field.id);
    return {
      id: field.id,
      name: field.name,
      text: value?.md.trim() ? value.md : null,
      adf: value?.md.trim() ? (value.adf ?? null) : null,
      ...(pending ? { pending } : {}),
    };
  });
}

/** A field's name on the issue (its screen, else its stored value's id). */
export function richFieldName(stored: IssueFieldsRow | null, id: RichFieldId) {
  return stored?.screen?.find((field) => field.id === id)?.name ?? null;
}
