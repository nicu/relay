import {
  Avatar,
  Button,
  Facts,
  Note,
  Text,
  testAttrs,
  type IssueLinkActions,
} from '../primitives';
import type { QuietReviewerView } from '../view-models/quietReviewer';
import { LinkedTextPresenter } from './LinkedTextPresenter';
import styles from './QuietReviewerPresenter.module.css';

/**
 * Why a Quiet reviewer item is in Inbox: what it blocks, when the review
 * was asked, the person's last activity, a note that this is activity only;
 * then who else knows its code, each with Reassign.
 */
export function QuietReviewerPresenter({
  view,
  linkFor,
  onReassign,
}: {
  view: QuietReviewerView;
  linkFor: (key: string) => IssueLinkActions & { href: string };
  onReassign: (personId: string) => void;
}) {
  return (
    <div {...testAttrs('quiet-reviewer')} className={styles.panel}>
      <section className={styles.section}>
        <Text testId="quiet-reviewer-title" variant="sideHeading" as="h3">
          Why it’s here
        </Text>
        <Facts
          testId="quiet-reviewer-facts"
          small
          items={view.facts.map((fact) => ({
            label: fact.label,
            value: (
              <Text variant="detail">
                <LinkedTextPresenter text={fact.value} linkFor={linkFor} />
              </Text>
            ),
          }))}
        />
        <Note testId="quiet-reviewer-note" icon="info">
          {view.note}
        </Note>
      </section>
      {view.others.length > 0 && (
        <section className={styles.section}>
          <Text
            testId="quiet-reviewer-others-title"
            variant="sideHeading"
            as="h3"
          >
            Who else knows this code
          </Text>
          {view.others.map((one) => (
            <div
              key={one.id}
              className={styles.person}
              {...testAttrs({
                id: 'quiet-reviewer-person',
                'data-person': one.id,
              })}
            >
              <Avatar
                testId="quiet-reviewer-person-avatar"
                name={one.face.name}
                src={one.face.avatarUrl}
                size="sm"
              />
              <span className={styles.name}>
                <Text
                  testId="quiet-reviewer-person-name"
                  variant="rowTitle"
                  truncate
                >
                  {one.face.name}
                </Text>
                <Text
                  testId="quiet-reviewer-person-detail"
                  variant="detailMuted"
                  truncate
                >
                  {one.detail}
                </Text>
              </span>
              <Button
                testId="quiet-reviewer-reassign"
                size="xs"
                onClick={() => onReassign(one.id)}
              >
                {view.reassignLabel}
              </Button>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
