import type { JiraClient } from './client';

export interface SiteField {
  id: string;
  name: string;
}

/** The site's custom fields, by name. */
export async function fetchCustomFields(
  client: JiraClient,
): Promise<SiteField[]> {
  const fields = await client.issueFields.getFields();
  return fields
    .filter((field) => field.custom && field.id && field.name)
    .map((field) => ({ id: field.id as string, name: field.name as string }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Custom field id of the site's testing instructions field ("Testing
 * Instructions", "Test steps"), if it has one.
 */
export function findTestStepsField(fields: SiteField[]) {
  const match = fields.find((field) =>
    /test(ing)?\s*(steps?|instructions?)/i.test(field.name),
  );
  return match?.id ?? null;
}

/** Custom field id of the site's sprint field (Jira Software's "Sprint"). */
export function findSprintField(fields: SiteField[]) {
  const match = fields.find((field) => /^sprints?$/i.test(field.name.trim()));
  return match?.id ?? null;
}

/**
 * Custom field id of the site's "Start date" (Jira Software's, which the
 * timeline and the epic page show), if it has one.
 */
export function findStartDateField(fields: SiteField[]) {
  const match = fields.find((field) =>
    /^start\s*date$/i.test(field.name.trim()),
  );
  return match?.id ?? null;
}

/**
 * Custom field ids of the site's story points: "Story Points" (company-managed
 * projects) and "Story point estimate" (team-managed); an issue has a value
 * in at most one of them.
 */
export function findStoryPointsFields(fields: SiteField[]) {
  return fields
    .filter((field) =>
      /^story\s*points?(\s*estimate)?$/i.test(field.name.trim()),
    )
    .map((field) => field.id);
}
