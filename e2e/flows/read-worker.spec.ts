// Relay's data process (docs/data-layer.md › Read worker): windows read the
// heavy queries from it, and when it stops they read from main until it's
// back, so pages keep working whatever happens to it.

import type { ElectronApplication } from '@playwright/test';
import { expect, test } from '../app';
import { issueRow, openIssue, ready, show } from '../helpers';

/**
 * The data process's pid, as main lists its processes: the fork's
 * `serviceName` is the metric's `name`.
 */
const dataProcess = (app: ElectronApplication) =>
  app.evaluate(
    ({ app: electron }) =>
      electron
        .getAppMetrics()
        .find(
          (metric) => metric.type === 'Utility' && metric.name === 'Relay Data',
        )?.pid ?? null,
  );

test('pages read from the data process, and still read when it stops', async ({
  app,
  page,
}) => {
  await ready(page);
  await expect.poll(() => dataProcess(app)).not.toBeNull();
  await show(page, 'myWork');
  await expect(issueRow(page, 'NW-118')).toBeVisible();

  // It stops: what's open still reads, from main.
  const pid = await dataProcess(app);
  await app.evaluate((_electron, id) => process.kill(id!, 'SIGKILL'), pid);
  await openIssue(page, 'NW-118');
  await show(page, 'myWork');
  await expect(issueRow(page, 'NW-112')).toBeVisible();

  // It starts again, and pages read from it as before.
  await expect
    .poll(
      async () => {
        const now = await dataProcess(app);
        return now !== null && now !== pid;
      },
      { timeout: 10_000 },
    )
    .toBe(true);
  await openIssue(page, 'NW-112');
});
