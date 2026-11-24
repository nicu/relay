// The Testing instructions condition's field and template (docs/rules.md ›
// Testing instructions): what its picker shows. Pure.

import type { SettingsInfo } from '../../shared/settings';
import type { SettingsSelectOption } from '../containers/SettingsSelectContainer';

/** The fields and what's in use now, as `settingsInfo` reads them. */
export type TestingInstructionsInfo = Pick<
  SettingsInfo,
  'fields' | 'testField' | 'testTemplate'
>;

const FIND_BY_NAME = 'Find by name';
const LEARNED = 'Learned from your issues';

/**
 * The field picker: Find by name (with what it found), then the site's
 * custom fields; a field the site lost shows by its id.
 */
export function testFieldChoice(
  info: TestingInstructionsInfo | undefined,
  chosen: string | null,
) {
  const fields = info?.fields ?? [];
  const found = info?.testField
    ? fields.find((field) => field.id === info.testField)
    : undefined;
  const shown =
    chosen === null
      ? found
        ? `${FIND_BY_NAME} · ${found.name}`
        : FIND_BY_NAME
      : (fields.find((field) => field.id === chosen)?.name ?? chosen);
  const options: SettingsSelectOption<string | null>[] = [
    { value: null, label: FIND_BY_NAME },
    ...(fields.length ? [{ separator: true as const }] : []),
    ...fields.map((field) => ({ value: field.id, label: field.name })),
  ];
  return { options, shown };
}

/** The template field's hint while empty: the template learned, if any. */
export const testTemplatePlaceholder = (
  info: TestingInstructionsInfo | undefined,
) => info?.testTemplate || LEARNED;
