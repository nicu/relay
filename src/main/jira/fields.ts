import type { JiraClient } from './client';

/**
 * Custom field id of the site's testing instructions field ("Testing
 * Instructions", "Test steps"), if it has one.
 */
export async function findTestStepsField(client: JiraClient) {
  const fields = await client.issueFields.getFields();
  const match = fields.find(
    (field) =>
      field.custom &&
      /test(ing)?\s*(steps?|instructions?)/i.test(field.name ?? ''),
  );
  return match?.id ?? null;
}
