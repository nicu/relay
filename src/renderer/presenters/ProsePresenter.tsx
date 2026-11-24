import { Fragment, type ReactNode } from 'react';
import {
  AttachmentChip,
  Prose,
  ProseChip,
  ProseCode,
  ProseCodeBlock,
  ProseDel,
  ProseEm,
  ProseHeading,
  ProseItem,
  ProseLink,
  ProseList,
  ProseMention,
  ProseParagraph,
  ProseQuote,
  ProseRule,
  ProseStrong,
  ProseTable,
  ProseUnderline,
  type IssueLinkActions,
  type TestId,
} from '../primitives';
import type { IssueRefView } from '../view-models/issueKey';
import type {
  ProseBlock,
  ProseCell,
  ProseInline,
  RenderAttachment,
} from '../view-models/prose';
import { IssueKeyPresenter } from './IssueKeyPresenter';
import { LinkedTextPresenter } from './LinkedTextPresenter';

interface ProsePresenterProps {
  /** The text's blocks (`richBlocks`, `markdownBlocks`). */
  blocks: ProseBlock[];
  linkFor: (key: string) => IssueLinkActions & { href: string };
  /** Opens a web link outside the app. */
  onOpenUrl: (url: string) => void;
  /** Draws an embedded file, named by its file name; a quiet chip without it. */
  renderAttachment?: RenderAttachment;
  /** Keys drawn as rows draw them (an Assistant answer). */
  issueRef?: (key: string) => IssueRefView | undefined;
  boxed?: boolean;
  /** What this text is (`comment-body`); `prose` without it. */
  testId?: TestId;
}

/**
 * Rich text, drawn: headings, lists and task boxes, code, quotes, tables,
 * links, mentions, status and date chips, embedded files (through
 * `renderAttachment`, a quiet chip without it). Keys become issue links,
 * `@Full Name` mentions; web links open in the browser. No HTML. A
 * comment, a description, an answer: one drawing, whatever it was read from.
 */
export function ProsePresenter({
  blocks,
  linkFor,
  onOpenUrl,
  renderAttachment,
  issueRef,
  boxed,
  testId,
}: ProsePresenterProps) {
  const inline = (runs: ProseInline[]): ReactNode[] =>
    runs.map((run, index) => {
      switch (run.kind) {
        case 'text':
          return (
            <LinkedTextPresenter
              key={index}
              text={run.text}
              linkFor={linkFor}
              mentions={run.mentions}
              issueRef={issueRef}
            />
          );
        case 'plain':
          return <Fragment key={index}>{run.text}</Fragment>;
        case 'break':
          return <br key={index} />;
        case 'code':
          return <ProseCode key={index}>{run.text}</ProseCode>;
        case 'strong':
          return <ProseStrong key={index}>{inline(run.children)}</ProseStrong>;
        case 'em':
          return <ProseEm key={index}>{inline(run.children)}</ProseEm>;
        case 'del':
          return <ProseDel key={index}>{inline(run.children)}</ProseDel>;
        case 'underline':
          return (
            <ProseUnderline key={index}>{inline(run.children)}</ProseUnderline>
          );
        case 'issue':
          return issueRef ? (
            <IssueKeyPresenter
              key={index}
              issueKey={run.key}
              keyLink={linkFor(run.key)}
              inText
              {...issueRef(run.key)}
            />
          ) : (
            <IssueKeyPresenter
              key={index}
              testId={{ id: 'issue-key', 'data-issue-key': run.key }}
              issueKey={run.key}
              keyLink={linkFor(run.key)}
              inline
            />
          );
        case 'web':
          return (
            <ProseLink
              key={index}
              testId={{ id: 'rich-text-link', 'data-href': run.href }}
              url={run.href}
              target={run.target}
              onOpen={() => onOpenUrl(run.href)}
            >
              {inline(run.children)}
            </ProseLink>
          );
        case 'attachment':
          return (
            <Fragment key={index}>
              {renderAttachment ? (
                renderAttachment(run.name, run.block)
              ) : (
                <AttachmentChip
                  testId="attachment-chip"
                  name={run.name}
                  icon="paperclip"
                  title={run.name}
                />
              )}
            </Fragment>
          );
        case 'mention':
          return <ProseMention key={index}>{run.label}</ProseMention>;
        case 'chip':
          return (
            <ProseChip testId={run.testId} key={index} tone={run.tone}>
              {run.label}
            </ProseChip>
          );
      }
    });

  const cell = (content: ProseCell) =>
    'inline' in content ? inline(content.inline) : content.blocks.map(block);

  const block = (node: ProseBlock, index: number): ReactNode => {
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
            header={node.header.map(cell)}
            rows={node.rows.map((row) => row.map(cell))}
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
