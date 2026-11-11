import {
  DIAGRAM_TITLES,
  depthRange,
  diagramDepth,
  type DiagramSpec,
} from '../../shared/code/diagram';
import { EPIC_PAGE } from '../../shared/pages';
import { issueOfPage } from '../../shared/tabs';

// What ⌘K › Diagram… offers (docs/plans/code-diagrams.md › Screens), and
// how a shown diagram changes: plain functions over the page and the
// linked repositories, so the menu and the page's buttons agree.

export interface DiagramChoice {
  label: string;
  spec: DiagramSpec;
}

/** The issue (an epic, or any issue) the shown page is about, if any. */
export function issueOfShownPage(page: string): string | null {
  if (page.startsWith(EPIC_PAGE)) return page.slice(EPIC_PAGE.length);
  return issueOfPage(page);
}

/**
 * The diagrams worth offering here: the shown issue's code first, then the
 * services, then each linked repository's module map and routes.
 */
export function diagramChoices(
  page: string,
  repos: readonly string[],
): DiagramChoice[] {
  const issue = issueOfShownPage(page);
  return [
    ...(issue
      ? [
          {
            label: `Code of ${issue}`,
            spec: { kind: 'epic', root: issue } as DiagramSpec,
          },
        ]
      : []),
    { label: DIAGRAM_TITLES.services, spec: { kind: 'services' } },
    ...repos.flatMap((repo): DiagramChoice[] => [
      {
        label: `${DIAGRAM_TITLES.modules} · ${repo}`,
        spec: { kind: 'modules', root: repo },
      },
      {
        label: `${DIAGRAM_TITLES.routes} · ${repo}`,
        spec: { kind: 'routes', root: repo },
      },
    ]),
  ];
}

/** The spec one level deeper (`by` 1) or shallower (-1); null at the end of its range. */
export function stepDepth(spec: DiagramSpec, by: 1 | -1): DiagramSpec | null {
  const range = depthRange(spec.kind);
  const now = diagramDepth(spec);
  const next = now + by;
  if (next < range.min || next > range.max) return null;
  return { ...spec, depth: next };
}

/** The spec with knowledge's overlays on, or off. */
export function toggleOverlays(spec: DiagramSpec): DiagramSpec {
  if (spec.overlays?.length) {
    const { overlays: _, ...rest } = spec;
    return rest;
  }
  return { ...spec, overlays: ['issues', 'commits'] };
}

/** What a header says under the title: what's drawn and how deep. */
export function diagramSummary(
  spec: DiagramSpec,
  nodes: number,
  edges: number,
): string {
  const range = depthRange(spec.kind);
  const depth = range.max > range.min ? ` · depth ${diagramDepth(spec)}` : '';
  const parts =
    spec.kind === 'sequence'
      ? `${edges} step${edges === 1 ? '' : 's'}`
      : `${nodes} node${nodes === 1 ? '' : 's'}`;
  return `${parts}${depth}`;
}
