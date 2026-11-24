import type { ReactNode } from 'react';
import { RailSection, type TestId } from '../primitives';

/**
 * A rail section that is a (virtual) list and nothing else: an epic's or a
 * project's Releases, Epics at risk, a release's Projects, the Releases
 * page's Shipped, Current and Next. Not drawn with nothing in it, unless
 * `always` (the Releases page's roles).
 */
export function RailListSectionPresenter({
  testId,
  title,
  count,
  list,
  always = false,
}: {
  testId: TestId;
  title: string;
  count: number;
  list: ReactNode;
  always?: boolean;
}) {
  if (count === 0 && !always) return null;
  return (
    <RailSection testId={testId} title={title} count={count}>
      {list}
    </RailSection>
  );
}
