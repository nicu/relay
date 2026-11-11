// The demo's captures (docs/plans/capture.md): an email from finance about
// NW-221, linked to it, and a Teams thread about NW-121, not linked yet, so
// Inbox's Captured group and NW-221's rail have something to show.

import { makeCapture } from '../data/capture-mutations';
import type { Database } from '../db/database';
import { createCaptureRepository } from '../db/captures';
import { createIssueRepository } from '../db/issues';

const HOUR_MS = 60 * 60_000;

const EMAIL = `From: Dana Whitfield <dana.whitfield@northwind-finance.example>
Sent: Monday, November 10, 2026 4:12 PM
To: Alex Morgan <alex@northwind.example>
Subject: RE: Supplier invoices for October

Hi Alex,

The October invoices from Baltic Timber are still a cent off against the supplier's PDF (NW-221). It only happens on the long ones, 40 lines and more.

Could the fix land before the month-end run on the 28th? Otherwise we correct each one by hand again.

Thanks,
Dana`;

const CHAT = `[10:02] Tom Becker: Suppliers keep asking why the lead time shows 0 days when they haven't filled it in (NW-121)
[10:04] Priya Nair: We should show "Not set" instead, and keep it out of the average
[10:05] Tom Becker: Agreed. And sort the ones without a lead time last`;

export function seedCaptures(db: Database, now: number) {
  const captures = createCaptureRepository(db);
  const issues = createIssueRepository(db);
  const seeded = [
    { id: 'cap-demo-email', text: EMAIL, issueKey: 'NW-221', hours: 3 },
    { id: 'cap-demo-chat', text: CHAT, issueKey: null, hours: 26 },
  ];
  for (const { id, text, issueKey, hours } of seeded) {
    const linked = issueKey
      ? issues.byKeys([issueKey]).get(issueKey)
      : undefined;
    const capture = makeCapture(
      { id, text, issueKey },
      linked,
      now - hours * HOUR_MS,
    );
    if (capture) captures.put(capture);
  }
}
