import type { ReactNode } from 'react';
import { DetailPanelLayout } from './DetailPanelLayout';
import { IssueRailLayout } from './IssueRailLayout';

/** The Assistant page's context column: its header, then its sections. */
export function AssistantContextLayout({
  header,
  children,
}: {
  header: ReactNode;
  children?: ReactNode;
}) {
  return (
    <DetailPanelLayout
      name="assistant-context"
      header={header}
      bare
      body={<IssueRailLayout>{children}</IssueRailLayout>}
    />
  );
}
