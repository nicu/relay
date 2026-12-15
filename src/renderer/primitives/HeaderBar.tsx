import {
  Children,
  cloneElement,
  createContext,
  Fragment,
  isValidElement,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
  type Ref,
} from 'react';
import { GhostButton } from './GhostButton';
import { Icon, type IconName } from './Icon';
import { ToolButton } from './ToolButton';
import { testAttrs, testPart, type TestId } from './testId';
import styles from './HeaderBar.module.css';

/** A row of the overflow menu, as the window's menu host draws it. */
export type HeaderMenuEntry =
  | {
      label: string;
      /** Its test id, where its label isn't enough (`menu-item-toolbars-customize`). */
      testId?: string;
      /** The button's icon, before the label. */
      lead?: ReactNode;
      checked?: boolean;
      enabled?: boolean;
      /** The shortcut, shown at the row's end. */
      meta?: string;
      submenu?: () => HeaderMenuEntry[] | Promise<HeaderMenuEntry[]>;
      run: () => void;
    }
  | { separator: true }
  | { header: string };

/**
 * Opens a header's overflow menu under its ⋯; resolves once it has closed.
 * `capture`: the rows a press would open as a menu, without opening it
 * (null when it opens none), so a folded button that drops a menu is a
 * submenu of the ⋯'s. The app gives it the window's menu host.
 */
export const HeaderMenuContext = createContext<{
  open: (entries: HeaderMenuEntry[], at: Element) => Promise<void>;
  close: () => void;
  capture: (press: () => void) => HeaderMenuEntry[] | null;
}>({ open: async () => {}, close: () => {}, capture: () => null });

type Capture = (press: () => void) => HeaderMenuEntry[] | null;

/**
 * A view's 40px header strip with a hairline under it. `dense`: the detail
 * panel's row (tighter gaps, never wraps). `toolbar`: the shorter row under
 * a panel's header that belongs to what it shows (a pane's tools). `sheet`: a modal sheet's taller title row. `barRef`: for a container that measures it.
 *
 * Three regions: the title (`children`), then `tabs` (a switch that scrolls
 * sideways once nothing else gives way), then `actions`, the row's trailing
 * cluster pushed to the end: tool buttons close together, or with
 * `controls` labelled buttons and switches spaced like the row's items.
 *
 * When the actions don't fit beside the title (its truncating text at its
 * shortest) and the tabs, they fold from the first one into a ⋯ at the
 * start, whose menu has a row for each folded button (a switch becomes a
 * submenu of checked rows, a toggle a checked row); they come back one at
 * a time as space allows. Each child of `actions` (fragments are opened)
 * folds as one, a `HeaderItem` too, whose `priority` says which fold first
 * (else the first ones). Folded ones stay mounted, out of sight, so their rows
 * press the real buttons.
 *
 * `hidden`: the `HeaderItem` ids the user keeps in the ⋯ (Customize
 * toolbar, docs/toolbars.md), folded whatever the room. `onCustomize`:
 * Configure toolbar…, the ⋯ menu's last row, or while nothing is folded a
 * small button of its own, last before the panel toggle (`HeaderItem`'s
 * `last`).
 */
export function HeaderBar({
  testId,
  dense,
  toolbar,
  sheet,
  barRef,
  tabs,
  actions,
  controls,
  hidden = NONE,
  onCustomize,
  children,
}: {
  testId?: TestId;
  dense?: boolean;
  toolbar?: boolean;
  sheet?: boolean;
  barRef?: Ref<HTMLDivElement>;
  tabs?: ReactNode;
  actions?: ReactNode;
  controls?: boolean;
  hidden?: readonly string[];
  onCustomize?: (items: string[]) => void;
  /** The title; none when the tabs lead the row. */
  children?: ReactNode;
}) {
  const target = testId ?? 'header-bar';
  const items = foldable(actions);
  // Those kept in the ⋯ whatever the room; the rest fold as it narrows.
  const kept = new Set(
    items
      .filter((item) => isHidden(item, hidden))
      .map((item) => String(item.key)),
  );
  // Lowest priority folds first; among equals, the first in the row.
  const order = items
    .filter((item) => !kept.has(String(item.key)))
    .map((item, index) => ({ item, index }))
    .sort(
      (a, b) => priorityOf(a.item) - priorityOf(b.item) || a.index - b.index,
    )
    .map(({ item }) => String(item.key));
  // Configure toolbar… names the controls this bar draws.
  const configure = configureOf(onCustomize, items);
  const fold = useFold(
    order,
    Boolean(tabs),
    // The ⋯ stays while it keeps hidden ones.
    kept.size > 0,
    configureEntries(configure),
  );
  const ownRef = useCallback(
    (element: HTMLDivElement | null) => {
      fold.barRef.current = element;
      if (typeof barRef === 'function') barRef(element);
      else if (barRef) barRef.current = element;
    },
    [barRef, fold.barRef],
  );
  const className = [
    styles.bar,
    dense && styles.dense,
    toolbar && styles.toolbar,
    sheet && styles.sheet,
    fold.squeezed && styles.squeezed,
  ]
    .filter(Boolean)
    .join(' ');
  const rowClass = [styles.row, controls && styles.controls]
    .filter(Boolean)
    .join(' ');
  const foldedKeys = new Set([...kept, ...order.slice(0, fold.count)]);
  const folded = items.filter((item) => foldedKeys.has(String(item.key)));
  const shown = items.filter((item) => !foldedKeys.has(String(item.key)));
  const drawItem = (item: ReactElement) => (
    <span
      key={item.key}
      className={
        fold.back.has(String(item.key))
          ? `${styles.item} ${styles.back}`
          : styles.item
      }
      data-fold={String(item.key)}
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget)
          fold.back.delete(String(item.key));
      }}
    >
      {item}
    </span>
  );
  return (
    <div {...testAttrs(target)} ref={ownRef} className={className}>
      {children && (
        <div
          {...testAttrs(testPart(target, 'title'))}
          ref={fold.leadRef}
          className={styles.lead}
        >
          {children}
        </div>
      )}
      {tabs && (
        <div ref={fold.tabsRef} className={styles.tabs}>
          {tabs}
        </div>
      )}
      {items.length > 0 && (
        <div className={styles.actions}>
          <div ref={fold.rowRef} className={rowClass}>
            {folded.length > 0 && (
              <span ref={fold.moreRef} className={styles.item}>
                <ToolButton
                  testId={testPart(target, 'more')}
                  size="header"
                  icon="more"
                  label="More"
                  popup
                  expanded={fold.open}
                  buttonRef={fold.moreButtonRef}
                  onClick={fold.openMenu}
                />
              </span>
            )}
            {withConfigure(
              shown.map(drawItem),
              shown,
              // Only in room the controls leave: it never folds one.
              folded.length === 0 && fold.gearFits && configure,
              testPart(target, 'configure'),
            )}
          </div>
          {folded.length > 0 && (
            <div
              ref={fold.stashRef}
              className={`${rowClass} ${styles.stash}`}
              aria-hidden
            >
              {folded.map((item) => (
                <span
                  key={item.key}
                  className={styles.item}
                  data-fold={String(item.key)}
                  data-group={itemProps(item).group}
                >
                  {item}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * A folded item's menu rows, read from what it draws (`data-icon`, too). A
 * button that drops a menu (a `HeaderMenu`, View) is a row whose submenu is
 * that menu, never a row that opens a second one.
 */
function entriesOf(item: HTMLElement, capture: Capture): HeaderMenuEntry[] {
  const nameOf = (element: HTMLElement) =>
    element.getAttribute('aria-label') || element.textContent?.trim() || '';
  const leadOf = (element: HTMLElement) => {
    const icon = element.dataset.icon as IconName | undefined;
    return icon ? <Icon name={icon} size="sm" /> : undefined;
  };
  const group = item.querySelector<HTMLElement>(
    '[role="radiogroup"], [role="tablist"]',
  );
  if (group) {
    const options = [
      ...group.querySelectorAll<HTMLElement>('[role="radio"], [role="tab"]'),
    ];
    return [
      {
        label: group.getAttribute('aria-label') ?? 'Show',
        submenu: () =>
          options.map((option) => ({
            label: nameOf(option),
            lead: leadOf(option),
            checked:
              option.getAttribute('aria-checked') === 'true' ||
              option.getAttribute('aria-selected') === 'true',
            run: () => option.click(),
          })),
        run: () => {},
      },
    ];
  }
  // A HeaderMenu: its button's row, its items the submenu.
  const trigger = item.querySelector<HTMLButtonElement>(
    '[data-fold-trigger] button',
  );
  const buttons = [
    ...item.querySelectorAll<HTMLButtonElement>('button'),
  ].filter((button) => !button.closest('[data-fold-trigger]'));
  const rowOf = (button: HTMLButtonElement): HeaderMenuEntry => {
    const pressed = button.getAttribute('aria-pressed');
    return {
      label: nameOf(button),
      lead: leadOf(button),
      enabled: !button.disabled,
      checked: pressed === null ? undefined : pressed === 'true',
      meta: button.dataset.shortcut,
      run: () => button.click(),
    };
  };
  if (trigger) {
    return [
      {
        label: nameOf(trigger),
        lead: leadOf(trigger),
        enabled: !trigger.disabled,
        submenu: () => buttons.map(rowOf),
        run: () => {},
      },
    ];
  }
  if (buttons.length === 0) {
    return item.querySelector('[role="separator"]')
      ? [{ separator: true }]
      : [];
  }
  return buttons.map((button) => {
    const row = rowOf(button);
    const popup = button.getAttribute('aria-haspopup');
    // Its menu's rows as a press would open them; read again each time the
    // submenu opens, so they show the data as it is then.
    const menu =
      popup && popup !== 'false' && !button.disabled
        ? capture(() => button.click())
        : null;
    return menu && 'label' in row
      ? {
          ...row,
          checked: undefined,
          submenu: () => capture(() => button.click()) ?? [],
          run: () => {},
        }
      : row;
  });
}

/**
 * The folded items' rows, in the bar's order, with a separator where an
 * item's `group` differs from the one before it.
 */
function stashEntries(stash: HTMLElement, capture: Capture): HeaderMenuEntry[] {
  let group: string | undefined;
  return [...stash.children].flatMap((child, index) => {
    const item = child as HTMLElement;
    const changed = index > 0 && item.dataset.group !== group;
    group = item.dataset.group;
    return [
      ...(changed ? [{ separator: true } as const] : []),
      ...entriesOf(item, capture),
    ];
  });
}

/** No separator first, last or twice in a row. */
function tidy(entries: HeaderMenuEntry[]): HeaderMenuEntry[] {
  return entries.filter(
    (entry, index) =>
      !('separator' in entry) ||
      (index > 0 &&
        index < entries.length - 1 &&
        !('separator' in entries[index + 1])),
  );
}

/** One of a `HeaderMenu`'s rows. */
export interface HeaderMenuItem {
  testId?: TestId;
  icon?: IconName;
  label: string;
  disabled?: boolean;
  onClick: () => void;
}

/**
 * A header button that drops a menu of `items` under itself (the
 * Timesheet's Export). Folded into the ⋯, it's a row whose submenu is its
 * items. Each item is a real button too, out of sight, so the
 * ⋯ and tests press the same thing the menu does.
 */
export function HeaderMenu({
  testId,
  icon,
  label,
  items,
}: {
  testId?: TestId;
  icon?: IconName;
  label: string;
  items: HeaderMenuItem[];
}) {
  const headerMenu = useContext(HeaderMenuContext);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  // A second press closes it, as the ⋯ does.
  const press = () => {
    if (open) {
      headerMenu.close();
      return;
    }
    const button = buttonRef.current;
    if (!button) return;
    setOpen(true);
    void headerMenu
      .open(
        items.map((item) => ({
          label: item.label,
          lead: item.icon ? <Icon name={item.icon} size="sm" /> : undefined,
          enabled: !item.disabled,
          run: item.onClick,
        })),
        button,
      )
      .finally(() => setOpen(false));
  };
  return (
    <span>
      <span data-fold-trigger>
        <GhostButton
          testId={testId}
          icon={icon}
          label={label}
          popup="menu"
          pressed={open}
          buttonRef={buttonRef}
          onClick={press}
        />
      </span>
      <span hidden>
        {items.map((item) => (
          <button
            key={item.label}
            {...testAttrs(item.testId, 'button', item.label)}
            type="button"
            data-icon={item.icon}
            disabled={item.disabled}
            onClick={item.onClick}
          >
            {item.label}
          </button>
        ))}
      </span>
    </span>
  );
}

/**
 * One item of a header's actions, folding as one, with how long it stays:
 * lower `priority` folds into the ⋯ first (default 0, then by position).
 * `id`: its control's in Customize toolbar (`TOOLBARS`), so the user can
 * keep it in the ⋯.
 */
export function HeaderItem({
  children,
}: {
  priority?: number;
  id?: string;
  /**
   * Its group in the ⋯'s menu: a separator where one item's group differs
   * from the one before it (the bar draws them side by side regardless).
   */
  group?: string;
  /** The bar's very last (the panel toggle): Configure toolbar goes before it. */
  last?: boolean;
  children: ReactNode;
}) {
  return <>{children}</>;
}

const NONE: readonly string[] = [];

const itemProps = (item: ReactElement) =>
  item.type === HeaderItem
    ? (item.props as {
        priority?: number;
        id?: string;
        group?: string;
        last?: boolean;
      })
    : {};

const priorityOf = (item: ReactElement) => itemProps(item).priority ?? 0;

const isHidden = (item: ReactElement, hidden: readonly string[]) => {
  const id = itemProps(item).id;
  return id !== undefined && hidden.includes(id);
};

/** Configure toolbar… for these items: their `HeaderItem` ids, sent. */
const configureOf = (
  onCustomize: ((items: string[]) => void) | undefined,
  items: ReactElement[],
) =>
  onCustomize &&
  (() =>
    onCustomize(
      items.flatMap((item) => {
        const id = itemProps(item).id;
        return id === undefined ? [] : [id];
      }),
    ));

/** Configure toolbar…, the ⋯ menu's last row. */
const configureEntries = (onCustomize: (() => void) | undefined) =>
  onCustomize
    ? [
        { separator: true as const },
        {
          label: 'Configure toolbar…',
          testId: 'menu-item-toolbars-customize',
          lead: <Icon name="lucide:settings-2" size="sm" />,
          run: onCustomize,
        },
      ]
    : [];

/**
 * The drawn items, and Configure toolbar's own button while nothing is in
 * a ⋯ (`configure`): last, but before a `last` item (the panel toggle).
 */
function withConfigure(
  drawn: ReactNode[],
  items: ReactElement[],
  configure: false | undefined | (() => void),
  testId: TestId | undefined,
): ReactNode[] {
  if (!configure) return drawn;
  const button = (
    <span key="configure" className={styles.item} data-configure>
      <ToolButton
        testId={testId}
        size="header"
        icon="lucide:settings-2"
        label="Configure toolbar…"
        onClick={configure}
      />
    </span>
  );
  const at = items.findIndex((item) => itemProps(item).last);
  return at < 0
    ? [...drawn, button]
    : [...drawn.slice(0, at), button, ...drawn.slice(at)];
}

/**
 * A row's controls that aren't a header's (an epic's filter bar): each
 * child shown, but those whose `HeaderItem` id is `hidden`, which a ⋯ before
 * them holds, as a `HeaderBar`'s does; no folding for room.
 */
export function ToolbarItems({
  testId,
  hidden = NONE,
  onCustomize,
  children,
}: {
  testId?: TestId;
  hidden?: readonly string[];
  /** Configure toolbar…: the ⋯'s last row, else a button of its own. */
  onCustomize?: (items: string[]) => void;
  children: ReactNode;
}) {
  const headerMenu = useContext(HeaderMenuContext);
  const stashRef = useRef<HTMLSpanElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const items = foldable(children);
  const folded = items.filter((item) => isHidden(item, hidden));
  const shown = items.filter((item) => !isHidden(item, hidden));
  const openMenu = () => {
    if (open) {
      headerMenu.close();
      return;
    }
    const stash = stashRef.current;
    const button = buttonRef.current;
    if (!stash || !button) return;
    const entries = tidy([
      ...stashEntries(stash, headerMenu.capture),
      ...configureEntries(configure),
    ]);
    setOpen(true);
    void headerMenu.open(entries, button).finally(() => setOpen(false));
  };
  const target = testId ?? 'toolbar';
  const configure = configureOf(onCustomize, items);
  return (
    <span className={styles.group}>
      {folded.length > 0 && (
        <>
          <ToolButton
            testId={testPart(target, 'more')}
            size="header"
            icon="more"
            label="More"
            popup
            expanded={open}
            buttonRef={buttonRef}
            onClick={openMenu}
          />
          <span ref={stashRef} className={styles.stash} aria-hidden>
            {folded.map((item) => (
              <span
                key={item.key}
                className={styles.item}
                data-group={itemProps(item).group}
              >
                {item}
              </span>
            ))}
          </span>
        </>
      )}
      {withConfigure(
        shown,
        shown,
        folded.length === 0 && configure,
        testPart(target, 'configure'),
      )}
    </span>
  );
}

/** The actions as separate items: fragments opened, nothing empty. */
function foldable(node: ReactNode, prefix = ''): ReactElement[] {
  const out: ReactElement[] = [];
  for (const child of Children.toArray(node)) {
    if (!isValidElement(child)) {
      if (typeof child === 'string' || typeof child === 'number') {
        out.push(<Fragment key={`${prefix}${out.length}`}>{child}</Fragment>);
      }
      continue;
    }
    const key = `${prefix}${String(child.key)}`;
    if (child.type === Fragment) {
      const props = child.props as { children?: ReactNode };
      out.push(...foldable(props.children, `${key}/`));
    } else {
      out.push(prefix ? cloneElement(child, { key }) : child);
    }
  }
  return out;
}

const SLACK = 0.5;

/**
 * How many leading actions are folded, kept so that the title's untruncated
 * part, the tabs and the shown actions fit the bar. Measured after every
 * render and whenever a region resizes; widths of items not shown are the
 * last ones measured, so a wrong guess corrects itself on the next pass.
 */
function useFold(
  keys: string[],
  hasTabs: boolean,
  alwaysMore: boolean,
  /** Rows after the folded ones' (Configure toolbar…). */
  extra: HeaderMenuEntry[],
) {
  const barRef = useRef<HTMLDivElement | null>(null);
  const leadRef = useRef<HTMLDivElement>(null);
  const tabsRef = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLSpanElement>(null);
  const moreButtonRef = useRef<HTMLButtonElement>(null);
  const stashRef = useRef<HTMLDivElement>(null);
  const headerMenu = useContext(HeaderMenuContext);
  const widths = useRef(new Map<string, number>());
  const moreWidth = useRef(0);
  // Configure toolbar…'s button, with its gap: room the controls never give.
  const gearWidth = useRef(0);
  const [gearFits, setGearFits] = useState(true);
  const [count, setCount] = useState(0);
  const [squeezed, setSqueezed] = useState(false);
  const [open, setOpen] = useState(false);
  const [, remeasure] = useReducer((n: number) => n + 1, 0);
  const total = keys.length;
  const shownCount = Math.min(count, total);

  // oxlint-disable-next-line react/exhaustive-deps -- measured after every render on purpose (see above); each setState is guarded, so it settles
  useLayoutEffect(() => {
    const bar = barRef.current;
    const lead = leadRef.current;
    const row = rowRef.current;
    if (!bar) return;
    if (!row) {
      if (squeezed) setSqueezed(false);
      return;
    }
    for (const element of bar.querySelectorAll<HTMLElement>('[data-fold]')) {
      widths.current.set(element.dataset.fold ?? '', element.offsetWidth);
    }
    if (moreRef.current) moreWidth.current = moreRef.current.offsetWidth;

    const style = getComputedStyle(bar);
    const gap = parseFloat(style.columnGap) || 0;
    const rowGap = parseFloat(getComputedStyle(row).columnGap) || 0;
    const tabs = tabsRef.current;
    const regions = (lead ? 1 : 0) + (tabs ? 1 : 0) + 1;
    const avail =
      bar.clientWidth -
      parseFloat(style.paddingLeft) -
      parseFloat(style.paddingRight) -
      gap * (regions - 1);
    // The title's part that can't give way: its truncating text at zero.
    let leadMin = 0;
    if (lead) {
      const width = lead.style.width;
      lead.style.width = '0px';
      leadMin = lead.scrollWidth;
      lead.style.width = width;
    }
    // The room as if Configure's button weren't there: it takes only what
    // the controls leave, so it never folds one.
    const gear = row.querySelector<HTMLElement>('[data-configure]');
    if (gear) gearWidth.current = gear.offsetWidth + rowGap;
    const room =
      avail -
      leadMin -
      (tabs?.scrollWidth ?? 0) -
      row.offsetWidth +
      (gear ? gearWidth.current : 0);
    const fits = room - gearWidth.current >= -SLACK;
    if (fits !== gearFits) setGearFits(fits);

    if (room < -SLACK) {
      if (shownCount < total) setCount(shownCount + 1);
      else if (!squeezed) setSqueezed(true);
      return;
    }
    if (squeezed) setSqueezed(false);
    if (shownCount > 0) {
      const next = widths.current.get(keys[shownCount - 1]) ?? 0;
      // The ⋯ leaves with the last one back, unless it keeps hidden ones.
      const grows =
        shownCount === 1 && !alwaysMore
          ? next - moreWidth.current
          : next + rowGap;
      if (room - grows >= -SLACK) setCount(shownCount - 1);
    }
  });

  // Regions resize with the window, the panel, or their own content.
  const hasActions = total > 0;
  useLayoutEffect(() => {
    const observer = new ResizeObserver(() => remeasure());
    for (const element of [
      barRef.current,
      tabsRef.current?.firstElementChild,
      rowRef.current,
    ]) {
      if (element) observer.observe(element);
    }
    return () => observer.disconnect();
  }, [hasTabs, hasActions]);

  // What comes back from the ⋯ slides in, until its animation ends (not on
  // the first measure: nothing was folded before it).
  const folded = keys.slice(0, shownCount);
  const lastFolded = useRef<string[]>([]);
  const back = useRef(new Set<string>()).current;
  for (const key of lastFolded.current) {
    if (!folded.includes(key)) back.add(key);
  }
  for (const key of folded) back.delete(key);
  useEffect(() => {
    lastFolded.current = folded;
  });

  // A second press on the ⋯ closes its menu, as a native one does.
  const openMenu = () => {
    if (open) {
      headerMenu.close();
      return;
    }
    const stash = stashRef.current;
    const button = moreButtonRef.current;
    if (!stash || !button) return;
    const entries = tidy([
      ...stashEntries(stash, headerMenu.capture),
      ...extra,
    ]);
    setOpen(true);
    void headerMenu.open(entries, button).finally(() => setOpen(false));
  };

  return {
    barRef,
    leadRef,
    tabsRef,
    rowRef,
    moreRef,
    moreButtonRef,
    stashRef,
    count: shownCount,
    squeezed,
    gearFits,
    open,
    back,
    openMenu,
  };
}
