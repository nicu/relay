import { createElement } from 'react';
import { diagramSpecInMermaid } from '../../shared/code/diagram-mermaid';
import { DiagramCodeBlockPresenter } from '../presenters/DiagramPresenter';
import type { RenderCodeBlock } from '../presenters/MarkdownPresenter';
import { runCommand } from './useCommands';

/**
 * An answer's code blocks: a diagram Relay wrote as Mermaid (its
 * `%% relay-diagram` line, docs/plans/code-diagrams.md) with Open diagram,
 * which opens its page; any other block as code.
 */
const renderCodeBlock: RenderCodeBlock = (language, text) => {
  const spec = language === 'mermaid' ? diagramSpecInMermaid(text) : null;
  return spec
    ? createElement(DiagramCodeBlockPresenter, {
        language,
        text,
        onOpen: () => void runCommand('diagram.open', { spec }),
      })
    : undefined;
};

export function useDiagramCodeBlocks(): RenderCodeBlock {
  return renderCodeBlock;
}
