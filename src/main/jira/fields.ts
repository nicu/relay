import type { JiraClient } from './client';

/** Custom field id of the site's "Test steps" field, if it has one. */
export async function findTestStepsField(client: JiraClient) {
  const fields = await client.issueFields.getFields();
  const match = fields.find(
    (field) => field.custom && /test\s*steps?/i.test(field.name ?? ''),
  );
  return match?.id ?? null;
}
