import type { AnalyzerInput } from '../../shared/analyzer';
import { createLocalStore, useLocalStore } from './localStore';

/** A mail to start from: an ask, a deadline, a key, a quoted reply. */
const SAMPLE: Omit<AnalyzerInput, 'sentAt'> = {
  kind: 'mail',
  subject: 'Re: Checkout rollout',
  text: [
    'Hi Alex,',
    '',
    'Could you confirm the rollout plan for PAY-404 by Friday? Customers can’t complete checkout on the old flow, so this is urgent.',
    '',
    'Thanks,',
    'Ana',
    '',
    'On Mon, 26 Oct 2026 at 10:02, Alex wrote:',
    '> Sure, I’ll look at it this week.',
  ].join('\n'),
};

/** What Develop › Analyzer reads, one per window, kept while the app runs. */
const input = createLocalStore<Omit<AnalyzerInput, 'sentAt'>>(SAMPLE);

export function useAnalyzerInput() {
  return [
    useLocalStore(input),
    (next: Partial<Omit<AnalyzerInput, 'sentAt'>>) =>
      input.set({ ...input.get(), ...next }),
  ] as const;
}
