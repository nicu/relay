// What `MoveIssuePresenter` draws, shaped.

import type { ReactNode } from 'react';

/** One field the move asks for, as the dialog shows it. */
export interface MoveFieldView {
  id: string;
  name: string;
  /** A typed field: how; a picked one gives `pick`. */
  input?: 'text' | 'paragraph' | 'number' | 'date';
  value?: string;
  /** An option field's picker (a button dropping its options). */
  pick?: ReactNode;
}
