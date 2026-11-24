// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { addDays, isoDate, startOfWeek } from '../../../shared/calendar';
import { testDatabase } from '../../../test/db';
import { createErrorLogRepository } from '../../db/error-log';
import { createSettings } from '../../db/settings';
import { createWorklogRepository } from '../../db/worklogs';
import { seedDemo } from '../seed';

let folder: string;
beforeEach(() => void (folder = mkdtempSync(join(tmpdir(), 'relay-seed-'))));
afterEach(() => {
  vi.useRealTimers();
  rmSync(folder, { recursive: true, force: true });
});

// e2e/flows/worklog-drafts.spec.ts drafts this week, whatever day it runs on.
it.each([16, 17, 18, 19, 20, 21, 22])(
  'the demo leaves a working day of this week to draft on Nov %i',
  (date) => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 10, date, 12) });
    const db = testDatabase();
    const errors = { repository: createErrorLogRepository(db) };
    seedDemo({ db, settings: createSettings(db), errors } as never, folder);

    const today = isoDate(new Date());
    const monday = startOfWeek(today);
    const logged = new Set(
      createWorklogRepository(db)
        .weekRows(monday)
        .map((row) => isoDate(new Date(row.started_at))),
    );
    const open = [0, 1, 2, 3, 4]
      .map((days) => addDays(monday, days))
      .filter((day) => day <= today && !logged.has(day));
    expect(open).not.toEqual([]);
  },
);
