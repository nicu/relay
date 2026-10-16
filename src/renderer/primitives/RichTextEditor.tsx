import { Mark, mergeAttributes, Node, type JSONContent } from '@tiptap/core';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import Mention from '@tiptap/extension-mention';
import { Placeholder } from '@tiptap/extensions';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import {
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from 'react';
import { createPortal } from 'react-dom';
import {
  ADF_BLOCK,
  ADF_INLINE,
  ADF_MARK,
  type RichNode,
} from '../../shared/rich-text';
import { proseMentionClass } from './Prose';
import styles from './RichTextEditor.module.css';

/** Someone `@` can mention. */
export interface MentionCandidate {
  id: string;
  name: string;
  avatarUrl?: string;
}

/** The `@` list while it's open: what to draw, and how to pick. */
export interface MentionListState {
  items: MentionCandidate[];
  selected: number;
  /** Where the `@` is, in window coordinates. */
  at: { left: number; top: number; bottom: number };
  pick: (index: number) => void;
}

export interface RichTextEditorHandle {
  focus: () => void;
  /** Replaces the content (after a send: empty). */
  setContent: (doc: RichNode) => void;
}

// ADF the editor has no node for, carried through whole as a chip, so
// editing never drops it (shared/rich-text.ts).
const AdfBlock = Node.create<{
  imageOf: (adf: RichNode) => string | null;
}>({
  name: ADF_BLOCK,
  group: 'block',
  atom: true,
  selectable: true,
  addOptions: () => ({ imageOf: () => null }),
  addAttributes: () => ({ adf: { default: null }, label: { default: '' } }),
  parseHTML: () => [{ tag: 'div[data-adf-block]' }],
  renderHTML({ node, HTMLAttributes }) {
    // An image Jira or the app has: drawn as it reads; anything else a chip.
    const adf = node.attrs.adf as RichNode | null;
    const src = adf ? this.options.imageOf(adf) : null;
    if (src) {
      return [
        'div',
        mergeAttributes(HTMLAttributes, {
          'data-adf-block': '',
          class: styles.image,
          contenteditable: 'false',
        }),
        ['img', { src, alt: String(node.attrs.label), draggable: 'false' }],
      ];
    }
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-adf-block': '',
        class: styles.chipBlock,
        contenteditable: 'false',
        title: 'Kept as it is in Jira',
      }),
      String(node.attrs.label),
    ];
  },
});

const AdfInline = Node.create({
  name: ADF_INLINE,
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes: () => ({ adf: { default: null }, label: { default: '' } }),
  parseHTML: () => [{ tag: 'span[data-adf-inline]' }],
  renderHTML: ({ node, HTMLAttributes }) => [
    'span',
    mergeAttributes(HTMLAttributes, {
      'data-adf-inline': '',
      class: styles.chip,
      contenteditable: 'false',
    }),
    String(node.attrs.label),
  ],
});

const AdfMark = Mark.create({
  name: ADF_MARK,
  // A text can carry several (a colour and a superscript).
  excludes: '',
  addAttributes: () => ({ mark: { default: null } }),
  parseHTML: () => [{ tag: 'span[data-adf-mark]' }],
  renderHTML: ({ HTMLAttributes }) => [
    'span',
    mergeAttributes(HTMLAttributes, { 'data-adf-mark': '' }),
    0,
  ],
});

/**
 * Rich text edited in place (a comment, a description), with the app's
 * tokens: Tiptap's editor over Jira's document model. ⌘↵ submits, Esc
 * cancels; ⌘Z is the editor's own history. `@` lists `mentions` while it
 * has a search; the caller draws the list (`renderMentions`).
 */
export function RichTextEditor({
  label,
  initial,
  placeholder,
  variant = 'editor',
  autoFocus,
  disabled,
  editorRef,
  onChange,
  onSubmit,
  onCancel,
  searchMentions,
  renderMentions,
  onFiles,
  imageOf,
}: {
  label: string;
  /** The document it starts with (Tiptap JSON). */
  initial: RichNode;
  placeholder?: string;
  /** `composer`: bare, inside the composer's box; `editor`: on its own well. */
  variant?: 'composer' | 'editor';
  autoFocus?: boolean;
  disabled?: boolean;
  editorRef?: Ref<RichTextEditorHandle>;
  onChange: (doc: RichNode) => void;
  onSubmit?: () => void;
  onCancel?: () => void;
  searchMentions?: (query: string) => Promise<MentionCandidate[]>;
  renderMentions?: (list: MentionListState) => ReactNode;
  /**
   * Files pasted or dropped in: what to insert for them (an image or a
   * file reference), at the caret or where they were dropped.
   */
  onFiles?: (files: File[]) => Promise<RichNode[]>;
  /** An image's address for a media block (`richImageOf`); none: a chip. */
  imageOf?: (adf: RichNode) => string | null;
}) {
  const [mentionList, setMentionList] = useState<MentionListState | null>(null);
  // Handlers change every render; the editor is made once.
  const latest = useRef({
    onChange,
    onSubmit,
    onCancel,
    searchMentions,
    onFiles,
    imageOf,
  });
  latest.current = {
    onChange,
    onSubmit,
    onCancel,
    searchMentions,
    onFiles,
    imageOf,
  };
  const listRef = useRef<MentionListState | null>(null);
  listRef.current = mentionList;
  // The list sits under the `@` (over it when there's no room below, as in
  // the composer docked at the window's foot), moved left if it would leave
  // the window. It's drawn on the body: a row or a scroller around the
  // editor would clip it or move it.
  const listBox = useRef<HTMLDivElement>(null);
  const [listAt, setListAt] = useState<{
    left: number;
    top: number;
    over: boolean;
  } | null>(null);
  useLayoutEffect(() => {
    const box = listBox.current;
    if (!mentionList || !box) return;
    const margin = 8;
    const below = mentionList.at.bottom;
    const above = mentionList.at.top - box.offsetHeight;
    const over =
      below + box.offsetHeight + margin > window.innerHeight && above > margin;
    setListAt({
      left: Math.max(
        margin,
        Math.min(
          mentionList.at.left,
          window.innerWidth - box.offsetWidth - margin,
        ),
      ),
      top: over ? above : below,
      over,
    });
  }, [mentionList]);

  const editor = useEditor({
    editable: !disabled,
    autofocus: autoFocus ? 'end' : false,
    content: initial as JSONContent,
    extensions: [
      StarterKit.configure({
        link: { openOnClick: false, autolink: true },
      }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Placeholder.configure({ placeholder: placeholder ?? '' }),
      AdfBlock.configure({
        imageOf: (adf) => latest.current.imageOf?.(adf) ?? null,
      }),
      AdfInline,
      AdfMark,
      Mention.configure({
        HTMLAttributes: { class: proseMentionClass },
        renderText: ({ node }) => `@${String(node.attrs.label ?? '')}`,
        renderHTML: ({ node, options }) => [
          'span',
          mergeAttributes(options.HTMLAttributes, { 'data-type': 'mention' }),
          `@${String(node.attrs.label ?? '')}`,
        ],
        suggestion: {
          char: '@',
          items: async ({ query }) =>
            (await latest.current.searchMentions?.(query)) ?? [],
          command: ({ editor: ed, range, props }) => {
            const person = props as unknown as MentionCandidate;
            ed.chain()
              .focus()
              .insertContentAt(range, [
                {
                  type: 'mention',
                  attrs: { id: person.id, label: person.name },
                },
                { type: 'text', text: ' ' },
              ])
              .run();
          },
          render: () => {
            const show = (props: {
              items: MentionCandidate[];
              clientRect?: (() => DOMRect | null) | null;
              command: (person: MentionCandidate) => void;
            }) => {
              const rect = props.clientRect?.();
              if (!rect || props.items.length === 0) {
                setMentionList(null);
                return;
              }
              setMentionList((current) => ({
                items: props.items,
                selected: Math.min(
                  current?.selected ?? 0,
                  props.items.length - 1,
                ),
                at: { left: rect.left, top: rect.top, bottom: rect.bottom },
                pick: (index) => {
                  const person = props.items[index];
                  if (person) props.command(person);
                },
              }));
            };
            return {
              onStart: (props) =>
                show(props as unknown as Parameters<typeof show>[0]),
              onUpdate: (props) =>
                show(props as unknown as Parameters<typeof show>[0]),
              onExit: () => setMentionList(null),
              onKeyDown: ({ event }) => {
                const list = listRef.current;
                if (!list) return false;
                if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                  const step = event.key === 'ArrowDown' ? 1 : -1;
                  setMentionList({
                    ...list,
                    selected:
                      (list.selected + step + list.items.length) %
                      list.items.length,
                  });
                  return true;
                }
                if (event.key === 'Enter' || event.key === 'Tab') {
                  list.pick(list.selected);
                  return true;
                }
                if (event.key === 'Escape') {
                  setMentionList(null);
                  return true;
                }
                return false;
              },
            };
          },
        },
      }),
    ],
    editorProps: {
      attributes: { 'aria-label': label, class: styles.content },
      handlePaste: (_view, event) => {
        const files = [...(event.clipboardData?.files ?? [])];
        const take = latest.current.onFiles;
        if (files.length === 0 || !take) return false;
        event.preventDefault();
        void take(files).then((nodes) => {
          if (nodes.length)
            liveEditor.current?.commands.insertContent(nodes as JSONContent[]);
        });
        return true;
      },
      handleDrop: (view, event, _slice, moved) => {
        const files = [...(event.dataTransfer?.files ?? [])];
        const take = latest.current.onFiles;
        if (moved || files.length === 0 || !take) return false;
        event.preventDefault();
        const at = view.posAtCoords({
          left: event.clientX,
          top: event.clientY,
        });
        void take(files).then((nodes) => {
          if (!nodes.length) return;
          const target = liveEditor.current;
          if (at)
            target?.commands.insertContentAt(at.pos, nodes as JSONContent[]);
          else target?.commands.insertContent(nodes as JSONContent[]);
        });
        return true;
      },
      handleKeyDown: (_view, event) => {
        if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
          event.preventDefault();
          latest.current.onSubmit?.();
          return true;
        }
        if (event.key === 'Escape' && latest.current.onCancel) {
          event.preventDefault();
          latest.current.onCancel();
          return true;
        }
        return false;
      },
    },
    onUpdate: ({ editor: ed }) =>
      latest.current.onChange(ed.getJSON() as RichNode),
  });

  // The editor, for handlers made with it (a paste resolves later).
  const liveEditor = useRef<Editor | null>(null);
  liveEditor.current = editor;

  useEffect(() => {
    editor?.setEditable(!disabled);
  }, [editor, disabled]);

  useImperativeHandle(
    editorRef,
    (): RichTextEditorHandle => ({
      focus: () => editor?.commands.focus('end'),
      setContent: (doc) =>
        (editor as Editor | null)?.commands.setContent(doc as JSONContent),
    }),
    [editor],
  );

  return (
    <div
      className={
        variant === 'composer'
          ? `${styles.editor} ${styles.composer}`
          : `${styles.editor} ${styles.well}`
      }
    >
      <EditorContent editor={editor} />
      {mentionList &&
        renderMentions &&
        createPortal(
          <div
            ref={listBox}
            className={
              listAt?.over
                ? `${styles.mentions} ${styles.over}`
                : styles.mentions
            }
            style={{
              left: listAt?.left ?? mentionList.at.left,
              top: listAt?.top ?? mentionList.at.bottom,
            }}
          >
            {renderMentions(mentionList)}
          </div>,
          document.body,
        )}
    </div>
  );
}
