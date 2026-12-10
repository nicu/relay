// Errors (website/guide/diagnostics.mdx): a new issue Jira refused, kept on
// the Errors page with what can be done about it.

import { API } from '../fake-jira';
import { dismissNotice, ready, show, showErrors } from '../helpers';
import { expect, test } from './shots';

test('the Errors page', async ({ page, jira, shot }) => {
  await ready(page);
  // Jira refuses the next issue made, as it would a missing field.
  jira.failNext({ method: 'POST', path: `${API}/issue` }, 400, [], {
    parent: 'Please select valid parent issue.',
  });
  await show(page, 'myWork');
  await page.getByTestId('issue-view-controls-new-issue').click();
  await page.getByTestId('new-issue-summary').fill('Empty price list copy');
  await page.getByTestId('new-issue-create').click();
  await jira.request({ method: 'POST', path: `${API}/issue` });
  await dismissNotice(page, /Jira refused a change on NEW-/);

  await showErrors(page);
  await page.getByTestId('error-row').first().click();
  await expect(page.getByTestId('pane-header-tool').first()).toBeVisible();
  await shot('diagnostics/errors');
});
