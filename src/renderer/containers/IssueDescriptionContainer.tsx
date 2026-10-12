import { useLayoutEffect, useState } from 'react';
import type { IssueLinkTarget } from '../hooks/useIssueLinks';
import { useTokenPx } from '../hooks/useTokenPx';
import { IssueDescriptionPresenter } from '../presenters/IssueDescriptionPresenter';

/**
 * An issue's description, clamped to a few lines until "Show more" unless it
 * starts expanded. Key it by issue so each one opens in its default state.
 */
export function IssueDescriptionContainer({
  state,
  message,
  text,
  linkFor,
  onOpenUrl,
  defaultExpanded = false,
}: {
  state: 'loading' | 'unavailable' | 'ready';
  message?: string;
  text: string;
  linkFor: (key: string) => IssueLinkTarget;
  onOpenUrl: (url: string) => void;
  defaultExpanded?: boolean;
}) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const clampHeight = useTokenPx('--prose-clamp-h');
  // The description's full height, followed as it appears and reflows.
  const [content, setContent] = useState<HTMLDivElement | null>(null);
  const [contentHeight, setContentHeight] = useState(0);
  useLayoutEffect(() => {
    if (!content) return;
    const measure = () => setContentHeight(content.clientHeight);
    const observer = new ResizeObserver(measure);
    observer.observe(content);
    measure();
    return () => observer.disconnect();
  }, [content]);

  return (
    <IssueDescriptionPresenter
      state={state}
      message={message}
      text={text}
      collapsed={!expanded}
      // Measured unclamped; a pixel of slack keeps rounding from showing it.
      collapsible={contentHeight > clampHeight + 1}
      onToggle={() => setExpanded((open) => !open)}
      contentRef={setContent}
      linkFor={linkFor}
      onOpenUrl={onOpenUrl}
    />
  );
}
