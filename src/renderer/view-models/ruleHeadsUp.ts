// What `RuleHeadsUpPresenter` draws, shaped.

/** One heads-up: its sentence, its tone, and a link (open the other rule, or a fix). */
export interface HeadsUpView {
  key: string;
  tone: 'warning' | 'info';
  text: string;
  action?: { label: string; onClick: () => void };
}
