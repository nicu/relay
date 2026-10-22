import { Fragment, type ReactNode } from 'react';
import { splitBareUrls } from '../../shared/markdown';
import type { RichMark, RichNode } from '../../shared/rich-text';
import {
  Prose,
  ProseChip,
  ProseCode,
  ProseCodeBlock,
  ProseDel,
  ProseEm,
  ProseHeading,
  ProseItem,
  ProseList,
  ProseMention,
  ProseParagraph,
  ProseQuote,
  ProseRule,
  ProseStrong,
  ProseTable,
  ProseUnderline,
  type IssueLinkActions,
} from '../primitives';
import { LinkedTextPresenter } from './LinkedTextPresenter';
import {
  embeddedFile,
  MarkdownPresenter,
  RichLinkPresenter,
  type RenderAttachment,
} from './MarkdownPresenter';

interface RichTextPresenterProps {
  /** Jira's ADF, when it was stored with the text. */
  adf?: unknown;
  /** The Markdown main derived from it: drawn when there's no ADF. */
  text: string;
  linkFor: (key: string) => IssueLinkActions & { href: string };
  /** Opens a web link outside the app. */
  onOpenUrl: (url: string) => void;
  /** Draws an embedded file, named by its file name; a quiet chip without it. */
  renderAttachment?: RenderAttachment;
  /** Show the host after every web link: text a model wrote. */
  revealLinkTargets?: boolean;
  boxed?: boolean;
}

const str = (value: unknown) =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : '';

const isNode = (value: unknown): value is RichNode =>
  !!value &&
  typeof value === 'object' &&
  typeof (value as RichNode).type === 'string';

const kids = (node: RichNode) => (node.content ?? []).filter(isNode);

/** A status lozenge's colour, as Jira names it, in the app's tones. */
const STATUS_TONES = {
  blue: 'info',
  green: 'ok',
  yellow: 'turn',
  red: 'bad',
  purple: 'rev',
} as const;

const textOf = (nodes: RichNode[]): string =>
  nodes.map((node) => node.text ?? textOf(kids(node))).join('');

function formatDate(timestamp: unknown) {
  const at = Number(timestamp);
  if (!Number.isFinite(at) || at <= 0) return null;
  return new Date(at).toLocaleDateString(undefined, {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/** A media node's file name, as main names it in the Markdown. */
const mediaName = (node: RichNode) =>
  str(node.attrs?.alt) ||
  str(node.attrs?.__fileName) ||
  str(node.attrs?.fileName);

/**
 * Jira rich text drawn from its ADF, with the same blocks as
 * `MarkdownPresenter`: mentions as names, task boxes, panels as quotes,
 * status lozenges and dates as chips, files through `renderAttachment`.
 * Issue keys become issue links; web links open in the browser. Without
 * ADF (rows stored before it was kept) it draws the Markdown.
 */
export function RichTextPresenter({
  adf,
  text,
  linkFor,
  onOpenUrl,
  renderAttachment,
  revealLinkTargets,
  boxed,
}: RichTextPresenterProps) {
  const doc =
    isNode(adf) && adf.type === 'doc' && Array.isArray(adf.content)
      ? adf
      : null;

  // A walk over the stored document, no editor: cheap for long threads.
  const draw = (doc: RichNode) => {
    const file = (node: RichNode, block: boolean, key: number) => {
      const name = mediaName(node);
      return (
        <Fragment key={key}>
          {name && node.attrs?.type !== 'external'
            ? embeddedFile(name, block, renderAttachment)
            : `[attachment: ${name || 'file'}]`}
        </Fragment>
      );
    };

    const marked = (
      content: ReactNode,
      label: string,
      marks: RichMark[],
      key: number,
    ): ReactNode => {
      let out = content;
      let href = '';
      for (const mark of marks) {
        if (mark.type === 'strong') out = <ProseStrong>{out}</ProseStrong>;
        else if (mark.type === 'em') out = <ProseEm>{out}</ProseEm>;
        else if (mark.type === 'strike') out = <ProseDel>{out}</ProseDel>;
        else if (mark.type === 'underline') {
          out = <ProseUnderline>{out}</ProseUnderline>;
        } else if (mark.type === 'link') href = str(mark.attrs?.href);
      }
      return href ? (
        <RichLinkPresenter
          key={key}
          href={href}
          label={label}
          revealTarget={revealLinkTargets}
          linkFor={linkFor}
          onOpenUrl={onOpenUrl}
        >
          {out}
        </RichLinkPresenter>
      ) : (
        <Fragment key={key}>{out}</Fragment>
      );
    };

    const inline = (nodes: RichNode[]): ReactNode[] =>
      nodes.map((node, index) => {
        const attrs = node.attrs ?? {};
        switch (node.type) {
          case 'text': {
            const marks = node.marks ?? [];
            const value = node.text ?? '';
            if (marks.some((mark) => mark.type === 'code')) {
              return marked(
                <ProseCode>{value}</ProseCode>,
                value,
                marks,
                index,
              );
            }
            const linked = marks.some((mark) => mark.type === 'link');
            return marked(
              linked
                ? value
                : splitBareUrls(value).map((part, at) =>
                    typeof part === 'string' ? (
                      <LinkedTextPresenter
                        key={at}
                        text={part}
                        linkFor={linkFor}
                      />
                    ) : (
                      <RichLinkPresenter
                        key={at}
                        href={part.href}
                        label={part.href}
                        revealTarget={revealLinkTargets}
                        linkFor={linkFor}
                        onOpenUrl={onOpenUrl}
                      >
                        {part.href}
                      </RichLinkPresenter>
                    ),
                  ),
              value,
              marks,
              index,
            );
          }
          case 'hardBreak':
            return <br key={index} />;
          case 'mention':
            return (
              <ProseMention key={index}>
                {`@${str(attrs.text).replace(/^@/, '') || 'someone'}`}
              </ProseMention>
            );
          case 'emoji':
            return (
              <Fragment key={index}>
                {str(attrs.text) || str(attrs.shortName)}
              </Fragment>
            );
          case 'status': {
            const label = str(attrs.text).toUpperCase();
            if (!label) return null;
            const color = str(attrs.color) as keyof typeof STATUS_TONES;
            return (
              <ProseChip key={index} tone={STATUS_TONES[color]}>
                {label}
              </ProseChip>
            );
          }
          case 'date': {
            const label = formatDate(attrs.timestamp);
            return label ? <ProseChip key={index}>{label}</ProseChip> : null;
          }
          case 'inlineCard': {
            const url = str(attrs.url);
            return url ? (
              <RichLinkPresenter
                key={index}
                href={url}
                label={url}
                revealTarget={revealLinkTargets}
                linkFor={linkFor}
                onOpenUrl={onOpenUrl}
              >
                {url}
              </RichLinkPresenter>
            ) : null;
          }
          case 'mediaInline':
            return file(node, false, index);
          case 'placeholder':
            return null;
          default:
            return node.content ? (
              <Fragment key={index}>{inline(kids(node))}</Fragment>
            ) : node.text ? (
              <Fragment key={index}>{node.text}</Fragment>
            ) : null;
        }
      });

    // Task items hold inline content; a nested task list follows its item.
    const tasks = (node: RichNode, key: number) => {
      const items: { done?: boolean; body: ReactNode[] }[] = [];
      kids(node).forEach((child, at) => {
        if (child.type === 'taskItem') {
          const content = kids(child);
          const inlineOnly = content.every((c) => !BLOCK_TYPES.has(c.type));
          items.push({
            done: child.attrs?.state === 'DONE',
            body: inlineOnly
              ? [<ProseParagraph key={at}>{inline(content)}</ProseParagraph>]
              : content.map(block),
          });
        } else if (items.length) {
          items[items.length - 1].body.push(block(child, at));
        } else {
          items.push({ body: [block(child, at)] });
        }
      });
      return (
        <ProseList key={key} ordered={false}>
          {items.map((item, at) => (
            <ProseItem key={at} task={item.done ?? false}>
              {item.body}
            </ProseItem>
          ))}
        </ProseList>
      );
    };

    const table = (node: RichNode, key: number) => {
      const rows = kids(node)
        .filter((row) => row.type === 'tableRow')
        .map((row) => kids(row));
      const cell = (cell: RichNode) => kids(cell).map(block);
      const [first = [], ...rest] = rows;
      return (
        <ProseTable
          key={key}
          header={first.map(cell)}
          rows={rest.map((row) => row.map(cell))}
        />
      );
    };

    const block = (node: RichNode, index: number): ReactNode => {
      const attrs = node.attrs ?? {};
      switch (node.type) {
        case 'paragraph':
          return (
            <ProseParagraph key={index}>{inline(kids(node))}</ProseParagraph>
          );
        case 'heading':
          return (
            <ProseHeading key={index} level={Number(attrs.level) || 1}>
              {inline(kids(node))}
            </ProseHeading>
          );
        case 'codeBlock':
          return (
            <ProseCodeBlock key={index} language={str(attrs.language)}>
              {textOf(kids(node))}
            </ProseCodeBlock>
          );
        case 'blockquote':
        case 'panel':
          return <ProseQuote key={index}>{kids(node).map(block)}</ProseQuote>;
        case 'rule':
          return <ProseRule key={index} />;
        case 'bulletList':
        case 'orderedList':
          return (
            <ProseList
              key={index}
              ordered={node.type === 'orderedList'}
              start={
                node.type === 'orderedList'
                  ? Number(attrs.order) || 1
                  : undefined
              }
            >
              {kids(node).map((item, at) => (
                <ProseItem key={at}>{kids(item).map(block)}</ProseItem>
              ))}
            </ProseList>
          );
        case 'taskList':
          return tasks(node, index);
        case 'decisionList':
          return (
            <ProseList key={index} ordered={false}>
              {kids(node).map((item, at) => (
                <ProseItem key={at}>
                  <ProseParagraph>{inline(kids(item))}</ProseParagraph>
                </ProseItem>
              ))}
            </ProseList>
          );
        case 'table':
          return table(node, index);
        case 'mediaSingle':
        case 'mediaGroup':
          // A group's files sit side by side, as Jira shows them.
          return (
            <ProseParagraph key={index}>
              {kids(node)
                .filter((child) => child.type === 'media')
                .map((child, at) => file(child, true, at))}
            </ProseParagraph>
          );
        case 'media':
          return (
            <ProseParagraph key={index}>{file(node, true, 0)}</ProseParagraph>
          );
        case 'expand':
        case 'nestedExpand': {
          const title = str(attrs.title);
          return (
            <Fragment key={index}>
              {title && (
                <ProseParagraph>
                  <ProseStrong>{title}</ProseStrong>
                </ProseParagraph>
              )}
              {kids(node).map(block)}
            </Fragment>
          );
        }
        case 'blockCard':
        case 'embedCard': {
          const url = str(attrs.url);
          return url ? (
            <ProseParagraph key={index}>
              <RichLinkPresenter
                href={url}
                label={url}
                revealTarget={revealLinkTargets}
                linkFor={linkFor}
                onOpenUrl={onOpenUrl}
              >
                {url}
              </RichLinkPresenter>
            </ProseParagraph>
          ) : null;
        }
        default:
          // Layouts, bodied macros and whatever comes next: their content.
          if (node.content) {
            return <Fragment key={index}>{kids(node).map(block)}</Fragment>;
          }
          return INLINE_TYPES.has(node.type) ? (
            <ProseParagraph key={index}>{inline([node])}</ProseParagraph>
          ) : null;
      }
    };

    return kids(doc).map(block);
  };

  if (!doc) {
    return (
      <MarkdownPresenter
        text={text}
        linkFor={linkFor}
        onOpenUrl={onOpenUrl}
        renderAttachment={renderAttachment}
        revealLinkTargets={revealLinkTargets}
        boxed={boxed}
      />
    );
  }
  return <Prose boxed={boxed}>{draw(doc)}</Prose>;
}

/** Block nodes that can sit in a task item (ADF's own hold only inline). */
const BLOCK_TYPES = new Set([
  'paragraph',
  'heading',
  'bulletList',
  'orderedList',
  'taskList',
  'codeBlock',
  'blockquote',
  'panel',
]);

/** ADF's inline nodes, drawn in a paragraph if they sit at block level. */
const INLINE_TYPES = new Set([
  'text',
  'mention',
  'emoji',
  'status',
  'date',
  'inlineCard',
  'mediaInline',
]);
