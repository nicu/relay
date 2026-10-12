import { Fragment, useMemo, type ReactNode } from 'react';
import {
  isSafeUrl,
  parseMarkdown,
  type MdBlock,
  type MdInline,
} from '../../shared/markdown';
import {
  AttachmentChip,
  IssueLink,
  Prose,
  ProseCode,
  ProseCodeBlock,
  ProseDel,
  ProseEm,
  ProseHeading,
  ProseItem,
  ProseLink,
  ProseList,
  ProseParagraph,
  ProseQuote,
  ProseRule,
  ProseStrong,
  ProseTable,
  type IssueLinkActions,
} from '../primitives';
import { LinkedTextPresenter } from './LinkedTextPresenter';

/** A link straight to an issue (`…/browse/ONE-12`), drawn as its key. */
const BROWSE = /\/browse\/([A-Z][A-Z0-9_]*-\d+)\/?(?:[?#].*)?$/;

interface MarkdownPresenterProps {
  /** Markdown as main writes it from Jira's rich text. */
  text: string;
  linkFor: (key: string) => IssueLinkActions & { href: string };
  /** Opens a web link outside the app. */
  onOpenUrl: (url: string) => void;
  /** Draws an embedded file, named by its file name; a quiet chip without it. */
  renderAttachment?: (name: string, block: boolean) => ReactNode;
  boxed?: boolean;
}

/**
 * Jira rich text, drawn: headings, lists, code, quotes, tables and links.
 * Issue keys become issue links; web links open in the browser. No HTML.
 */
export function MarkdownPresenter({
  text,
  linkFor,
  onOpenUrl,
  renderAttachment,
  boxed,
}: MarkdownPresenterProps) {
  const blocks = useMemo(() => parseMarkdown(text), [text]);

  const inline = (nodes: MdInline[]): ReactNode[] =>
    nodes.map((node, index) => {
      switch (node.kind) {
        case 'text':
          return (
            <LinkedTextPresenter
              key={index}
              text={node.text}
              linkFor={linkFor}
            />
          );
        case 'break':
          return <br key={index} />;
        case 'code':
          return <ProseCode key={index}>{node.text}</ProseCode>;
        case 'strong':
          return <ProseStrong key={index}>{inline(node.children)}</ProseStrong>;
        case 'em':
          return <ProseEm key={index}>{inline(node.children)}</ProseEm>;
        case 'del':
          return <ProseDel key={index}>{inline(node.children)}</ProseDel>;
        case 'attachment':
          return (
            <Fragment key={index}>
              {renderAttachment ? (
                renderAttachment(node.name, node.block)
              ) : (
                <AttachmentChip
                  name={node.name}
                  icon="paperclip"
                  title={node.name}
                />
              )}
            </Fragment>
          );
        case 'link': {
          const issueKey = BROWSE.exec(node.href)?.[1];
          if (issueKey) {
            return (
              <IssueLink
                key={index}
                issueKey={issueKey}
                variant="inline"
                {...linkFor(issueKey)}
              />
            );
          }
          if (!isSafeUrl(node.href)) return inline(node.children);
          return (
            <ProseLink
              key={index}
              url={node.href}
              onOpen={() => onOpenUrl(node.href)}
            >
              {inline(node.children)}
            </ProseLink>
          );
        }
      }
    });

  const block = (node: MdBlock, index: number): ReactNode => {
    switch (node.kind) {
      case 'paragraph':
        return (
          <ProseParagraph key={index}>{inline(node.children)}</ProseParagraph>
        );
      case 'heading':
        return (
          <ProseHeading key={index} level={node.level}>
            {inline(node.children)}
          </ProseHeading>
        );
      case 'code':
        return (
          <ProseCodeBlock key={index} language={node.language}>
            {node.text}
          </ProseCodeBlock>
        );
      case 'quote':
        return <ProseQuote key={index}>{node.blocks.map(block)}</ProseQuote>;
      case 'rule':
        return <ProseRule key={index} />;
      case 'list':
        return (
          <ProseList key={index} ordered={node.ordered} start={node.start}>
            {node.items.map((item, at) => (
              <ProseItem key={at} task={item.task}>
                {item.blocks.map(block)}
              </ProseItem>
            ))}
          </ProseList>
        );
      case 'table':
        return (
          <ProseTable
            key={index}
            header={node.header.map(inline)}
            rows={node.rows.map((row) => row.map(inline))}
          />
        );
    }
  };

  return <Prose boxed={boxed}>{blocks.map(block)}</Prose>;
}
