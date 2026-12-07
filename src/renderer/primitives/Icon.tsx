import { createElement, useEffect, useState, type ReactNode } from 'react';
import {
  isLucideName,
  loadLucide,
  lucideNow,
  type LucideIconName,
  type LucideNode,
} from './lucide';
import {
  AlarmClock,
  ArrowDownLeft,
  ArrowLeft,
  ArrowDownWideNarrow,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpFromLine,
  ArrowUpNarrowWide,
  ArrowUpRight,
  Ban,
  Bell,
  BookOpen,
  Bookmark,
  Bug,
  Calendar,
  ChartGantt,
  Check,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  ChevronsDownUp,
  ChevronsRight,
  ChevronsUpDown,
  CircleAlert,
  CircleCheck,
  CircleCheckBig,
  CircleSlash,
  Clock,
  CloudOff,
  Contrast,
  Copy,
  Database,
  Diamond,
  Ellipsis,
  ExternalLink,
  File,
  FolderGit2,
  Funnel,
  GitBranch,
  GitCommitHorizontal,
  GitPullRequest,
  GripVertical,
  Image,
  Inbox,
  Info,
  Keyboard,
  Link,
  List,
  ListFilter,
  ListTree,
  Locate,
  Lock,
  Maximize,
  Menu,
  MessageSquare,
  MessageSquarePlus,
  Minus,
  PanelLeft,
  PanelRight,
  Paperclip,
  Pencil,
  PictureInPicture2,
  Pin,
  EyeOff,
  Play,
  Plug,
  Plus,
  RefreshCcw,
  Reply,
  RefreshCw,
  RotateCcwClock,
  RotateCw,
  Route,
  Search,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Square,
  SquareCheck,
  SquareKanban,
  SquarePen,
  SquareStack,
  Star,
  Trash,
  TriangleAlert,
  Undo2,
  User,
  Video,
  X,
  Zap,
  type IconNode,
} from 'lucide';

interface Glyph {
  viewBox: string;
  stroke: number;
  body: ReactNode;
  /** Glyphs drawn for crisp 1px caption buttons use butt caps. */
  caps?: 'round' | 'butt';
}

/** The app's own glyphs, for what Lucide has no icon of. */
const GLYPHS = {
  // A change not in Jira yet: a dashed ring around an up-arrow.
  outbox: {
    viewBox: '0 0 24 24',
    stroke: 2.1,
    body: (
      <>
        <circle cx="12" cy="12" r="9" strokeDasharray="2.6 2.6" />
        <path d="M12 16.5V8M8.5 11.5 12 8l3.5 3.5" />
      </>
    ),
  },
  'my-work': {
    viewBox: '0 0 24 24',
    stroke: 1.8,
    body: (
      <>
        <circle cx="12" cy="12" r="8.5" />
        <path d="M12 7.5a4.5 4.5 0 0 1 0 9z" fill="currentColor" />
      </>
    ),
  },
  // Nobody's yet: My work's circle, dashed, with room to take it.
  triage: {
    viewBox: '0 0 24 24',
    stroke: 1.8,
    body: (
      <>
        <circle cx="12" cy="12" r="8.5" strokeDasharray="3.3 2.4" />
        <path d="M12 8.5v7M8.5 12h7" />
      </>
    ),
  },
  'inbox-clear': {
    viewBox: '0 0 24 24',
    stroke: 1.4,
    body: (
      <>
        <path d="M3 13h5l1.5 2.5h5L16 13h5" />
        <path d="M5.5 5h13L21 13v6H3v-6z" />
        <path d="m9.5 9 2 2 3.5-3.5" />
      </>
    ),
  },
  'caption-minimize': {
    viewBox: '0 0 10 10',
    stroke: 1,
    caps: 'butt',
    body: <path d="M0 5.5h10" />,
  },
  'caption-maximize': {
    viewBox: '0 0 10 10',
    stroke: 1,
    caps: 'butt',
    body: <rect x="0.5" y="0.5" width="9" height="9" rx="1.5" />,
  },
  'caption-restore': {
    viewBox: '0 0 10 10',
    stroke: 1,
    caps: 'butt',
    body: (
      <>
        <rect x="0.5" y="2.5" width="7" height="7" rx="1.2" />
        <path d="M2.5 2.5V1.8A1.3 1.3 0 0 1 3.8.5h4.4A1.3 1.3 0 0 1 9.5 1.8v4.4a1.3 1.3 0 0 1-1.3 1.3h-.7" />
      </>
    ),
  },
  'caption-close': {
    viewBox: '0 0 10 10',
    stroke: 1,
    caps: 'butt',
    body: <path d="M0.5 0.5l9 9M9.5 0.5l-9 9" />,
  },
  'round-minimize': {
    viewBox: '0 0 24 24',
    stroke: 2.4,
    body: <path d="M7 13h10" />,
  },
  'round-maximize': {
    viewBox: '0 0 24 24',
    stroke: 2.2,
    body: <rect x="6" y="6" width="12" height="12" rx="2" />,
  },
  'round-restore': {
    viewBox: '0 0 24 24',
    stroke: 2.2,
    body: <rect x="8" y="8" width="8" height="8" rx="1.5" />,
  },
  'round-close': {
    viewBox: '0 0 24 24',
    stroke: 2.4,
    body: <path d="m7 7 10 10M17 7 7 17" />,
  },
  /** Unread: a hollow dot (the item is unread; marks it read). */
  'dot-hollow': {
    viewBox: '0 0 24 24',
    stroke: 2,
    body: <circle cx="12" cy="12" r="4.5" />,
  },
  /** Read: a filled dot (marks it unread). */
  'dot-filled': {
    viewBox: '0 0 24 24',
    stroke: 2,
    body: <circle cx="12" cy="12" r="4.5" fill="currentColor" />,
  },
} satisfies Record<string, Glyph>;

/**
 * The app's icon names drawn with Lucide's icons (lucide.dev), imported here
 * so they draw at once; `fill` for a solid one (a filled star).
 */
const LUCIDE_GLYPHS = {
  refused: { node: CircleAlert },
  offline: { node: CloudOff },
  syncing: { node: RefreshCw },
  menu: { node: Menu },
  'sidebar-left': { node: PanelLeft },
  'sidebar-right': { node: PanelRight },
  back: { node: ChevronLeft },
  forward: { node: ChevronRight },
  // The window's history, arrows: chevrons step a page's dates and items.
  'history-back': { node: ArrowLeft },
  'history-forward': { node: ArrowRight },
  search: { node: Search },
  inbox: { node: Inbox },
  board: { node: SquareKanban },
  list: { node: List },
  timeline: { node: ChartGantt },
  'sort-asc': { node: ArrowUpNarrowWide },
  'sort-desc': { node: ArrowDownWideNarrow },
  'status-change': { node: RotateCw },
  comment: { node: MessageSquare },
  reply: { node: Reply },
  person: { node: User },
  link: { node: Link },
  'circle-check-big': { node: CircleCheckBig },
  clock: { node: Clock },
  external: { node: ExternalLink },
  rule: { node: ListFilter },
  system: { node: Locate },
  more: { node: Ellipsis },
  filter: { node: Funnel },
  sliders: { node: SlidersHorizontal },
  overflow: { node: ChevronsRight },
  chevron: { node: ChevronRight },
  sparkle: { node: Sparkles },
  skill: { node: BookOpen },
  outline: { node: ListTree },
  calendar: { node: Calendar },
  release: { node: ArrowUpFromLine },
  capture: { node: MessageSquarePlus },
  check: { node: Check },
  minus: { node: Minus },
  lock: { node: Lock },
  'diamond-hollow': { node: Diamond },
  'diamond-filled': { node: Diamond, fill: true },
  snooze: { node: AlarmClock },
  'check-circle': { node: CircleCheck },
  ban: { node: Ban },
  'circle-slash': { node: CircleSlash },
  flow: { node: Route },
  bell: { node: Bell },
  plus: { node: Plus },
  close: { node: X },
  'collapse-all': { node: ChevronsDownUp },
  'expand-all': { node: ChevronsUpDown },
  'chevron-down': { node: ChevronDown },
  'chevron-up': { node: ChevronUp },
  grip: { node: GripVertical },
  warning: { node: TriangleAlert },
  stop: { node: Square },
  contrast: { node: Contrast },
  keyboard: { node: Keyboard },
  sync: { node: RefreshCw },
  plug: { node: Plug },
  database: { node: Database },
  info: { node: Info },
  gear: { node: Settings },
  cog: { node: Settings },
  history: { node: RotateCcwClock },
  dock: { node: PanelRight },
  pin: { node: Pin },
  'eye-off': { node: EyeOff },
  'chat-float': { node: PictureInPicture2 },
  'chat-page': { node: Maximize },
  copy: { node: Copy },
  regenerate: { node: RefreshCcw },
  undo: { node: Undo2 },
  play: { node: Play },
  'type-epic': { node: Zap },
  'type-bug': { node: Bug },
  'type-story': { node: Bookmark },
  'type-task': { node: SquareCheck },
  'type-subtask': { node: SquareStack },
  'type-other': { node: Square },
  star: { node: Star },
  'star-filled': { node: Star, fill: true },
  branch: { node: GitBranch },
  repo: { node: FolderGit2 },
  'pull-request': { node: GitPullRequest },
  commit: { node: GitCommitHorizontal },
  trash: { node: Trash },
  pencil: { node: Pencil },
  compose: { node: SquarePen },
  'arrow-up-right': { node: ArrowUpRight },
  'arrow-down-left': { node: ArrowDownLeft },
  'arrow-left-right': { node: ArrowLeftRight },
  paperclip: { node: Paperclip },
  file: { node: File },
  image: { node: Image },
  video: { node: Video },
} satisfies Record<string, { node: IconNode; fill?: boolean }>;

/**
 * One of the app's icon names (Lucide's where it has one, else the app's own
 * glyph), or any of Lucide's by its name (`lucide:file-down`).
 */
export type IconName =
  | keyof typeof GLYPHS
  | keyof typeof LUCIDE_GLYPHS
  | LucideIconName;
export type IconSize = 'xs' | 'sm' | 'row' | 'disclosure' | 'md' | 'hero';

interface IconProps {
  name: IconName;
  size?: IconSize;
}

/** A Lucide icon's elements, once loaded; nothing until then or if unknown. */
function useLucide(name: LucideIconName | null) {
  const [node, setNode] = useState<LucideNode | null | undefined>(() =>
    name ? lucideNow(name) : null,
  );
  useEffect(() => {
    if (!name) return;
    let live = true;
    setNode(lucideNow(name));
    void loadLucide(name).then((loaded) => {
      if (live) setNode(loaded);
    });
    return () => {
      live = false;
    };
  }, [name]);
  return node;
}

/** Lucide's icons draw as the app's glyphs do: 24px grid, a 2px stroke. */
const lucideGlyph = (
  node: LucideNode | IconNode | null | undefined,
  fill?: boolean,
): Glyph => ({
  viewBox: '0 0 24 24',
  stroke: 2,
  body: node?.map(([tag, attributes], index) =>
    createElement(tag, {
      ...attributes,
      ...(fill ? { fill: 'currentColor' } : {}),
      key: index,
    }),
  ),
});

const hasOwn = (record: object, key: string) =>
  Object.prototype.hasOwnProperty.call(record, key);

export function Icon({ name, size = 'md' }: IconProps) {
  const lucide = isLucideName(name) ? name : null;
  const node = useLucide(lucide);
  const glyph: Glyph = lucide
    ? lucideGlyph(node)
    : hasOwn(LUCIDE_GLYPHS, name)
      ? lucideGlyph(
          LUCIDE_GLYPHS[name as keyof typeof LUCIDE_GLYPHS].node,
          'fill' in LUCIDE_GLYPHS[name as keyof typeof LUCIDE_GLYPHS],
        )
      : GLYPHS[name as keyof typeof GLYPHS];
  const dimension = `var(--icon-${size})`;
  return (
    <svg
      viewBox={glyph.viewBox}
      fill="none"
      stroke="currentColor"
      strokeWidth={glyph.stroke}
      strokeLinecap={glyph.caps ?? 'round'}
      strokeLinejoin="round"
      aria-hidden="true"
      style={{
        width: dimension,
        height: dimension,
        flex: 'none',
        // The control around it gets the hover, so its tooltip doesn't drop
        // when the pointer crosses the glyph.
        pointerEvents: 'none',
      }}
    >
      {glyph.body}
    </svg>
  );
}

// Assistant v2 (conversation UI): names stored as data (a skill's icon).
/** Whether a stored name is a glyph here (a skill's icon from a file). */
export function isIconName(name: string): name is IconName {
  return hasOwn(GLYPHS, name) || hasOwn(LUCIDE_GLYPHS, name);
}
