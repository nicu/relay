// What `TargetQuestionPresenter` draws, shaped.

/** What "Which issue is this for?" shows (built as the repository question). */
export type TargetQuestionView =
  /** `Which issue is this for? [PAY-12] [PAY-14]` */
  | { state: 'asking'; text: string; candidates: string[] }
  /** `For PAY-12 · Change` */
  | { state: 'answered'; text: string }
  /** Something else was asked instead: a quiet note, no action. */
  | { state: 'dropped'; text: string };
