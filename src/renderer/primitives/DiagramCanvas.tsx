import { useId, type KeyboardEvent, type MouseEvent } from 'react';
import { testAttrs, type TestId } from './testId';
import styles from './DiagramCanvas.module.css';

/** A box to draw, already placed. */
export interface CanvasNode {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  lines: string[];
  /** `focus`: what the diagram is about; `outside`: not indexed; `actor`: who calls. */
  tone: 'plain' | 'focus' | 'outside' | 'actor';
  opens: boolean;
}

export interface CanvasGroup {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
}

export interface CanvasEdge {
  id: string;
  points: { x: number; y: number }[];
  label?: string;
  labelAt?: { x: number; y: number };
  dashed: boolean;
  /** Leaves the process (HTTP, a command): a heavier line. */
  outward: boolean;
}

export interface CanvasLayout {
  width: number;
  height: number;
  groups: CanvasGroup[];
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  lifelines: { id: string; x: number; y1: number; y2: number }[];
}

/**
 * A laid-out diagram (code diagrams' boxes and arrows, a sequence's parts
 * and steps) as SVG in the theme's colours: groups as soft regions, nodes
 * as cards, lines with an arrowhead, dashed where only a name links them.
 * A node that opens something is a button (click, ↵ or Space).
 */
export function DiagramCanvas({
  testId,
  layout,
  lineH,
  pad,
  label,
  onOpen,
}: {
  testId?: TestId;
  layout: CanvasLayout;
  /** A text line's height and a node's padding, as the layout used them. */
  lineH: number;
  pad: number;
  label: string;
  onOpen?: (id: string, event: MouseEvent | KeyboardEvent) => void;
}) {
  const arrow = `diagram-arrow-${useId().replace(/:/g, '')}`;
  const open = (id: string, event: MouseEvent | KeyboardEvent) => {
    event.preventDefault();
    onOpen?.(id, event);
  };
  return (
    <svg
      {...testAttrs(testId, 'diagram-canvas')}
      className={styles.canvas}
      width={layout.width}
      height={layout.height}
      viewBox={`0 0 ${layout.width} ${layout.height}`}
      role="img"
      aria-label={label}
    >
      <defs>
        <marker
          id={arrow}
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="7"
          markerHeight="7"
          orient="auto-start-reverse"
        >
          <path className={styles.arrow} d="M0,0 L10,5 L0,10 z" />
        </marker>
      </defs>
      {layout.groups.map((group) => (
        <g key={group.id} data-testid="diagram-group" data-group-id={group.id}>
          <rect
            className={styles.group}
            x={group.x}
            y={group.y}
            width={group.w}
            height={group.h}
          />
          <text
            className={styles.groupLabel}
            x={group.x + pad}
            y={group.y + pad + lineH / 2}
            dominantBaseline="middle"
          >
            {group.label}
          </text>
        </g>
      ))}
      {layout.lifelines.map((line) => (
        <line
          key={line.id}
          className={styles.lifeline}
          x1={line.x}
          x2={line.x}
          y1={line.y1}
          y2={line.y2}
        />
      ))}
      {layout.edges.map((edge) => (
        <g key={edge.id} data-testid="diagram-edge" data-edge-id={edge.id}>
          <polyline
            className={`${styles.edge} ${edge.outward ? styles.outward : ''} ${edge.dashed ? styles.dashed : ''}`}
            points={edge.points.map(({ x, y }) => `${x},${y}`).join(' ')}
            markerEnd={`url(#${arrow})`}
          />
          {edge.label && edge.labelAt && (
            <text
              className={styles.edgeLabel}
              x={edge.labelAt.x}
              y={edge.labelAt.y}
              textAnchor="middle"
              dominantBaseline="middle"
            >
              {edge.label}
            </text>
          )}
        </g>
      ))}
      {layout.nodes.map((node) => (
        <g
          key={node.id}
          data-testid="diagram-node"
          data-node-id={node.id}
          className={`${styles.node} ${styles[node.tone] ?? ''} ${node.opens ? styles.opens : ''}`}
          {...(node.opens
            ? {
                role: 'button',
                tabIndex: 0,
                'aria-label': [node.label, ...node.lines].join(', '),
                onClick: (event: MouseEvent) => open(node.id, event),
                onKeyDown: (event: KeyboardEvent) => {
                  if (event.key === 'Enter' || event.key === ' ')
                    open(node.id, event);
                },
              }
            : {})}
        >
          <rect
            className={styles.box}
            x={node.x}
            y={node.y}
            width={node.w}
            height={node.h}
          />
          <text x={node.x + pad} dominantBaseline="middle">
            <tspan
              className={styles.label}
              x={node.x + pad}
              y={node.y + pad + lineH / 2}
            >
              {node.label}
            </tspan>
            {node.lines.map((line, i) => (
              <tspan
                key={i}
                className={styles.detail}
                x={node.x + pad}
                y={node.y + pad + lineH * (i + 1.5)}
              >
                {line}
              </tspan>
            ))}
          </text>
        </g>
      ))}
    </svg>
  );
}
