import { formatAge, plural } from '../../shared/format';
import { addressName } from '../../shared/mail';
import type { Rule } from '../../shared/rules/model';
import { useMailIntakePreview } from '../data/useMail';
import { useNow } from '../hooks/useNow';
import { useStore } from '../hooks/useStore';
import {
  MailExampleRowPresenter,
  MailIntakePreviewPresenter,
  type MailExampleView,
} from '../presenters/MailIntakePreviewPresenter';
import { RailListContainer } from './RailListContainer';

/** `1 310`: thousands apart, as the plan writes them. */
const count = (n: number) => n.toLocaleString('en').replace(/,/g, ' ');

/**
 * An intake rule's Preview (docs/plans/email.md › Intake rules): its dry
 * run over the stored envelopes, the draft in its place among the saved
 * rules, read again as it's edited and as mail arrives.
 */
export function MailIntakePreviewContainer({ draft }: { draft: Rule }) {
  const preview = useMailIntakePreview(draft);
  const account = useStore('mail.status').account;
  const now = useNow();
  const data = preview.data;

  const summary = !account
    ? 'Connect mail in Settings › Mail to see what this rule picks.'
    : !data
      ? 'Reading the stored messages…'
      : data.of === 0
        ? `No messages stored from the last ${plural(data.days, 'day')} yet.`
        : `Picks ${count(data.picks)} of ${count(data.of)} ${data.of === 1 ? 'message' : 'messages'} from the last ${plural(data.days, 'day')}.`;

  const examples: MailExampleView[] = (data?.examples ?? []).map((example) => ({
    id: example.id,
    subject: example.subject || '(no subject)',
    meta: [
      example.from && addressName(example.from),
      example.folder,
      formatAge(example.date, now),
    ]
      .filter(Boolean)
      .join(' · '),
  }));

  return (
    <MailIntakePreviewPresenter
      summary={summary}
      list={
        <RailListContainer<MailExampleView>
          items={examples}
          getKey={(example) => example.id}
          getLabel={(example) => example.subject}
          label="Messages it picks"
          renderItem={(example) => (
            <MailExampleRowPresenter example={example} />
          )}
        />
      }
    />
  );
}
