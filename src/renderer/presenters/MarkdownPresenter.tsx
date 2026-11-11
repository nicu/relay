import { Fragment, useMemo, type ReactNode } from 'react';
import { isIssueKey } from '../../shared/issue-key';
import {
  inlineText,
  parseMarkdown,
  type MdBlock,
  type MdInline,
} from '../../shared/markdown';
import { richLink } from '../../shared/rich-link';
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
  type TestId,
} from '../primitives';
import { IssueKeyPresenter, type IssueRefView } from './IssueKeyPresenter';
import { LinkedTextPresenter } from './LinkedTextPresenter';

/** Draws an embedded file, named by its file name. */
export type RenderAttachment = (name: string, block: boolean) => ReactNode;
/**
 * Draws a fenced code block another way (a diagram Relay wrote, with Open
 * diagram); undefined draws it as code.
 */
export type RenderCodeBlock = (
  language: string,
  text: string,
) => ReactNode | undefined;

/** An embedded file: drawn by the caller, else a quiet chip. */
export function embeddedFile(
  name: string,
  block: boolean,
  renderAttachment?: RenderAttachment,
): ReactNode {
  return renderAttachment ? (
    renderAttachment(name, block)
  ) : (
    <AttachmentChip
      testId="attachment-chip"
      name={name}
      icon="paperclip"
      title={name}
    />
  );
}

/**
 * A link in rich text: a link to an issue is drawn as its key; a safe web
 * link opens outside the app, its real host shown after it when the text
 * reads as another address (or always, with `revealTarget`); any other is
 * just its text.
 */
export function RichLinkPresenter({
  href,
  label,
  revealTarget,
  linkFor,
  onOpenUrl,
  issueRef,
  children,
}: {
  href: string;
  /** The link's text, as plain text: checked against where it goes. */
  label: string;
  /** Show the host after every web link (text a model wrote). */
  revealTarget?: boolean;
  linkFor: (key: string) => IssueLinkActions & { href: string };
  onOpenUrl: (url: string) => void;
  /** Keys drawn as rows draw them (`LinkedTextPresenter`'s `issueRef`). */
  issueRef?: (key: string) => IssueRefView | undefined;
  children: ReactNode;
}) {
  const link = richLink(href, label, revealTarget);
  if (link.kind === 'issue' && issueRef) {
    return (
      <IssueKeyPresenter
        issueKey={link.key}
        keyLink={linkFor(link.key)}
        inText
        {...issueRef(link.key)}
      />
    );
  }
  if (link.kind === 'issue') {
    return (
      <IssueLink
        testId={{ id: 'issue-key', 'data-issue-key': link.key }}
        issueKey={link.key}
        variant="inline"
        {...linkFor(link.key)}
      />
    );
  }
  if (link.kind === 'text') return <>{children}</>;
  return (
    <ProseLink
      testId={{ id: 'rich-text-link', 'data-href': href }}
      url={href}
      target={link.target}
      onOpen={() => onOpenUrl(href)}
    >
      {children}
    </ProseLink>
  );
}

interface MarkdownPresenterProps {
  /** Markdown as main writes it from Jira's rich text. */
  text: string;
  linkFor: (key: string) => IssueLinkActions & { href: string };
  /** Opens a web link outside the app. */
  onOpenUrl: (url: string) => void;
  /** Draws an embedded file, named by its file name; a quiet chip without it. */
  renderAttachment?: RenderAttachment;
  /** Keys drawn as rows draw them (an Assistant answer). */
  issueRef?: (key: string) => IssueRefView | undefined;
  /** Show the host after every web link: text a model wrote. */
  revealLinkTargets?: boolean;
  renderCodeBlock?: RenderCodeBlock;
  boxed?: boolean;
  /** What this text is (`comment-body`); `prose` without it. */
  testId?: TestId;
}

/**
 * Jira rich text, drawn: headings, lists, code, quotes, tables and links.
 * Issue keys become issue links, `@Full Name` mentions, as `RichTextPresenter`
 * draws them from ADF; web links open in the browser. No HTML.
 */
export function MarkdownPresenter({
  text,
  linkFor,
  onOpenUrl,
  renderAttachment,
  issueRef,
  revealLinkTargets,
  renderCodeBlock,
  boxed,
  testId,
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
              mentions
              issueRef={issueRef}
            />
          );
        case 'break':
          return <br key={index} />;
        case 'code':
          // A key in backticks (models often write `PAY-12`) is still a key.
          return isIssueKey(node.text) ? (
            <LinkedTextPresenter
              key={index}
              text={node.text}
              linkFor={linkFor}
              issueRef={issueRef}
            />
          ) : (
            <ProseCode key={index}>{node.text}</ProseCode>
          );
        case 'strong':
          return <ProseStrong key={index}>{inline(node.children)}</ProseStrong>;
        case 'em':
          return <ProseEm key={index}>{inline(node.children)}</ProseEm>;
        case 'del':
          return <ProseDel key={index}>{inline(node.children)}</ProseDel>;
        case 'attachment':
          return (
            <Fragment key={index}>
              {embeddedFile(node.name, node.block, renderAttachment)}
            </Fragment>
          );
        case 'link':
          return (
            <RichLinkPresenter
              key={index}
              href={node.href}
              label={inlineText(node.children)}
              revealTarget={revealLinkTargets}
              linkFor={linkFor}
              onOpenUrl={onOpenUrl}
              issueRef={issueRef}
            >
              {inline(node.children)}
            </RichLinkPresenter>
          );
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
      case 'code': {
        const drawn = renderCodeBlock?.(node.language, node.text);
        return drawn !== undefined ? (
          <Fragment key={index}>{drawn}</Fragment>
        ) : (
          <ProseCodeBlock key={index} language={node.language}>
            {node.text}
          </ProseCodeBlock>
        );
      }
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

  return (
    <Prose testId={testId} boxed={boxed}>
      {blocks.map(block)}
    </Prose>
  );
}
