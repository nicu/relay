// The demo's captures (docs/plans/capture.md): an email from finance about
// NW-221, linked to it (its rail's Captures), and a Teams thread about
// NW-121, not linked. Both are already Done in Inbox, so Inbox shows the
// seed's items as the flows expect; ⌘K › Capture Clipboard (the demo's own
// clipboard) adds one that shows.

import { makeCapture } from '../data/capture-mutations';
import type { Database } from '../db/database';
import { captureItemId } from '../../shared/capture';
import type { CaptureClipboard } from '../capture/commands';
import { createCaptureRepository } from '../db/captures';
import { createInboxRepository, emptyState } from '../db/inbox';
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
  const inbox = createInboxRepository(db);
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
    if (!capture) continue;
    captures.put(capture);
    inbox.saveState({
      ...emptyState(captureItemId(id)),
      readThrough: capture.createdAt,
      clearedThrough: capture.createdAt,
    });
  }
}

/**
 * Demo mode's clipboard (RELAY_DEMO): always this conversation, so the
 * shortcut and ⌘K show what they do without reading the computer's.
 */
export const DEMO_CLIPBOARD_TEXT = `[09:41] Priya Nair: The supplier invoice totals are still off by a cent on NW-221 for the Lisbon warehouse.
[09:43] Sam Okafor: Only when the price list has three decimals? We saw that in staging too.
[09:44] Priya Nair: Yes, and the export to finance rounds again. Can we get this fixed before the month-end run?`;

export const demoClipboard: CaptureClipboard = {
  read: async () => ({ text: DEMO_CLIPBOARD_TEXT, html: '' }),
};
