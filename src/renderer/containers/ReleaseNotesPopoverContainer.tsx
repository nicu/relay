import { useState } from 'react';
import { issueKeyProject } from '../../shared/issue-key';
import { releaseKeyName } from '../../shared/pages';
import { useReleasePage } from '../data/useReleasePage';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { menuOrigin } from '../hooks/menuHost';
import { ReleaseNotesPopoverPresenter } from '../presenters/ReleaseNotesPopoverPresenter';
import type { FloatingAnchor } from '../primitives';
import { acrossReadiness } from '../view-models/releaseReadiness';
import { ReleaseNotesContainer } from './ReleaseNotesContainer';

/**
 * A release's notes across projects, in a popover from its page's toolbar
 * (`releases.showNotes`, Notes): each line edited in place, Copy.
 */
export function ReleaseNotesPopoverContainer({
  releaseKey,
}: {
  releaseKey: string;
}) {
  const page = useReleasePage(releaseKey).data;
  const [anchor, setAnchor] = useState<FloatingAnchor | null>(null);
  useCommandHandler('releases.showNotes', () => {
    if (anchor) return setAnchor(null);
    const at = menuOrigin();
    setAnchor(at instanceof Element ? { element: at, align: 'end' } : at);
  });
  if (!anchor || !page || page.total === 0) return null;
  const name = page.name || releaseKeyName(releaseKey);
  const spelling = new Map(page.projects.map((p) => [p.project, p.release]));
  return (
    <ReleaseNotesPopoverPresenter
      anchor={anchor}
      onDismiss={() => setAnchor(null)}
    >
      <ReleaseNotesContainer
        release={name}
        notes={page.notes}
        readiness={acrossReadiness(page)}
        noteOf={(key) => {
          const project = issueKeyProject(key);
          return { project, release: spelling.get(project) ?? name };
        }}
        onCopy={() => void runCommand('releases.copyNotes', { release: name })}
      />
    </ReleaseNotesPopoverPresenter>
  );
}
