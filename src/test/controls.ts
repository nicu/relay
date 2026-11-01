// What counts as a control, shared by the component tests (`testIds.ts`) and
// the page sweep (`e2e/reuse.spec.ts`). No test runner in here: Playwright and
// Vitest both load it, and `controlsWithoutTestId` also runs in the page.

export const CONTROLS = [
  'button',
  'a[href]',
  'input',
  'textarea',
  'select',
  '[role=button]',
  '[role=menuitem]',
  '[role=option]',
  '[role=tab]',
  '[role=switch]',
  '[role=checkbox]',
  '[contenteditable=true]',
].join(', ');

/**
 * The controls in `container` with no `data-testid`, each as its tag, role
 * and name, to find it by. `visibleOnly` skips what isn't on screen (a real
 * page only: a test DOM has no layout).
 */
export function controlsWithoutTestId(
  container: Element,
  { controls, visibleOnly }: { controls: string; visibleOnly?: boolean },
) {
  return [...container.querySelectorAll(controls)]
    .filter((element) => !element.hasAttribute('data-testid'))
    .filter((element) => !visibleOnly || element.getClientRects().length > 0)
    .map((element) => {
      const role = element.getAttribute('role');
      const name =
        element.getAttribute('aria-label') ??
        element.getAttribute('title') ??
        element.textContent?.trim().slice(0, 40);
      return `<${element.tagName.toLowerCase()}${role ? ` role="${role}"` : ''}>${name ? ` "${name}"` : ''}`;
    });
}
