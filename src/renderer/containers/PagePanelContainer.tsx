import type { ReactNode } from 'react';
import { useIssueTools } from '../hooks/useIssueTools';
import { DetailPanelLayout } from '../layouts/DetailPanelLayout';
import type { DetailHeaderTool } from '../view-models/inboxDetailHeader';
import { PaneHeaderPresenter } from '../presenters/PaneHeaderPresenter';

/** A page's own pane: its title and its body. */
export interface PagePaneSpec {
  label: string;
  lead?: ReactNode;
  body: ReactNode;
  /**
   * The body is laid out in the panel's usual padded scroll (a summary),
   * not on its own (a rail).
   */
  padded?: boolean;
  /** Its own buttons on the header's toolbar row (an error's Retry, Open). */
  tools?: DetailHeaderTool[];
}

/**
 * A page's own right side (docs/ui-structure.md › Page layouts): an
 * epic's, a project's or a release's rail, Activity's day, an error, a
 * search result. One header shape: its title, then its tools; an issue's
 * (`toolsKey`, the epic's) when it is about one.
 */
export function PagePanelContainer({
  page,
  toolsKey,
}: {
  page: PagePaneSpec;
  /** Whose actions the header has (an epic's); none: the pane's own tools. */
  toolsKey?: string;
}) {
  const tools = useIssueTools(toolsKey ?? '');
  return (
    <DetailPanelLayout
      bare={!page.padded}
      header={
        <PaneHeaderPresenter
          label={page.label}
          lead={page.lead}
          {...(toolsKey ? tools : { tools: page.tools ?? [] })}
        />
      }
      body={page.body}
    />
  );
}
