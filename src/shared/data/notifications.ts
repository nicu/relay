// Desktop notifications the rules showed, kept for Notification history.

export interface NotificationEntry {
  id: number;
  /** Epoch ms. */
  at: number;
  /** Notifications shown together share a batch (one per sync). */
  batch: number;
  title: string;
  body?: string;
  issueKey?: string;
  /** The issue's type name, when the issue is stored locally. */
  issueType?: string;
  eventId?: string;
  ruleId?: string;
}
