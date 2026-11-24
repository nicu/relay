// What `IssueKeyPresenter` draws, shaped.

import type { StatusKind } from '../../shared/workflow';
import type { IssueTypeView } from './issueRow';

/** What a key in text knows of its issue, when Relay holds it. */
export interface IssueRefView {
  status?: StatusKind;
  type?: IssueTypeView;
}
