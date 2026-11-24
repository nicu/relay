import { Children, isValidElement, type ReactNode } from 'react';

/**
 * What finds an element in a test: its `data-testid`, plus, for one of many
 * rows, the `data-*` attributes saying which one it is
 * (`{ id: 'issue-row', 'data-issue-key': 'ONE-12' }`).
 */
export type TestId =
  | string
  | { id: string; [attribute: `data-${string}`]: string | number | undefined };

/** The words a node draws, however deep (`<b>Mark</b> as done`). */
function textOf(node: ReactNode): string {
  return Children.toArray(node)
    .map((child) =>
      isValidElement(child)
        ? textOf((child.props as { children?: ReactNode }).children)
        : String(child),
    )
    .join(' ');
}

const slug = (text: string) =>
  text
    .replace(/(\p{Ll})(\p{Lu})/gu, '$1-$2')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '');

/**
 * The id of something nobody named: its kind, then its accessible name in
 * kebab case (`button-mark-as-done`); the kind alone with no words to go on.
 */
export function deriveTestId(kind: string, name?: ReactNode): string {
  const words = slug(textOf(name));
  return words ? `${kind}-${words}` : kind;
}

/**
 * The attributes for an element's root: `testId` when given, else derived
 * from `kind` and `name`. With no `kind`, nothing is set unless it's named.
 */
export function testAttrs(
  testId: TestId | undefined,
  kind?: string,
  name?: ReactNode,
): { [attribute: `data-${string}`]: string | number | undefined } {
  const target = testId ?? (kind ? deriveTestId(kind, name) : undefined);
  if (target === undefined) return {};
  if (typeof target === 'string') return { 'data-testid': target };
  const { id, ...data } = target;
  return { 'data-testid': id, ...data };
}

/** A part of something with an id: `issue-row` and `check`: `issue-row-check`. */
export function testPart(
  testId: TestId | undefined,
  part: string,
): string | undefined {
  if (testId === undefined) return undefined;
  return `${typeof testId === 'string' ? testId : testId.id}-${slug(part)}`;
}

/**
 * The id of a control that runs a command: its kind, then the command's id
 * in kebab case (`menu-item-timers-stop`, `button-inbox-mark-all-read`). It
 * names the action, not its words, so a copy change keeps it, and the same
 * action has the same id wherever it's drawn.
 */
export function commandTestId(kind: string, command: string): string {
  return `${kind}-${slug(command)}`;
}
