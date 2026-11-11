import { createElement, useMemo } from 'react';
import {
  diagramPage,
  type DiagramModel,
  type DiagramSpec,
} from '../../shared/code/diagram';
import { toMermaid } from '../../shared/code/diagram-mermaid';
import { DEFAULT_PREFERENCES, type Preferences } from '../../shared/settings';
import { readOnce } from '../data/client';
import { Icon } from '../primitives';
import {
  diagramChoices,
  stepDepth,
  toggleOverlays,
} from '../view-models/diagramChoices';
import { menuOrigin, requestMenu } from './menuHost';
import { runCommand, useCommandHandler } from './useCommands';
import type { MenuEntry } from './useContextMenu';
import { useStore } from './useStore';

const lead = createElement(Icon, { name: 'outline', size: 'sm' });

/**
 * ⌘K › Diagram… (docs/plans/code-diagrams.md): with a spec, its page;
 * without one, a menu of what can be drawn here: the shown issue's code,
 * the services, each repository's modules and routes, and a route's
 * sequence (the routes read from the code index as the submenu opens).
 */
export function useDiagramOpen(go: (page: string) => void, shown: string) {
  const prefs =
    (useStore('app.preferences') as Preferences | undefined) ??
    DEFAULT_PREFERENCES;
  const repos = useMemo(
    () => prefs.repositories.map((repo) => repo.name),
    [prefs.repositories],
  );
  useCommandHandler('diagram.open', async (params) => {
    if (params?.spec) {
      go(diagramPage(params.spec));
      return;
    }
    const entries: MenuEntry[] = [
      ...diagramChoices(shown, repos).map((choice): MenuEntry => ({
        label: choice.label,
        lead,
        run: () => go(diagramPage(choice.spec)),
      })),
      {
        label: 'Sequence of a route',
        lead,
        run: () => undefined,
        submenu: async () => {
          const routes = await readOnce('codeRoutes', {});
          return routes.length
            ? routes.map(({ route, handler }): MenuEntry => ({
                label: route.label,
                ...(handler ? { meta: handler.label } : {}),
                run: () =>
                  go(diagramPage({ kind: 'sequence', root: route.id })),
              }))
            : [{ header: 'No routes in the code index' }];
        },
      },
    ];
    const at = menuOrigin();
    await requestMenu(entries, at instanceof Element ? { element: at } : at, {
      label: 'Diagram',
      search: 'Find a diagram or route…',
    });
  });
}

/**
 * The shown diagram's commands, while its page shows: one level deeper or
 * shallower (a new page in the history, so Back returns), copy as Mermaid,
 * knowledge's overlays on or off.
 */
export function useDiagramPage(
  spec: DiagramSpec,
  model: DiagramModel | undefined,
) {
  const deeper = stepDepth(spec, 1);
  const shallower = stepDepth(spec, -1);
  const actions = useMemo(
    () => ({
      deeper: deeper
        ? () => void runCommand('diagram.open', { spec: deeper })
        : undefined,
      shallower: shallower
        ? () => void runCommand('diagram.open', { spec: shallower })
        : undefined,
      copyMermaid: model
        ? () => {
            void runCommand('app.copyText', { text: toMermaid(model) });
            void runCommand('app.toast', {
              message: 'Copied the diagram as Mermaid',
            });
          }
        : undefined,
      toggleOverlays: () =>
        void runCommand('diagram.open', { spec: toggleOverlays(spec) }),
    }),
    [deeper, shallower, model, spec],
  );
  useCommandHandler('diagram.deeper', () => actions.deeper?.(), !!deeper);
  useCommandHandler(
    'diagram.shallower',
    () => actions.shallower?.(),
    !!shallower,
  );
  useCommandHandler(
    'diagram.copyMermaid',
    () => actions.copyMermaid?.(),
    !!model,
  );
  useCommandHandler('diagram.toggleOverlays', actions.toggleOverlays);
  return actions;
}
