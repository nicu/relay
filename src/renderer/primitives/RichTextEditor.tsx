import { Mark, mergeAttributes, Node, type JSONContent } from '@tiptap/core';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import Mention, { type MentionNodeAttrs } from '@tiptap/extension-mention';
import { Placeholder } from '@tiptap/extensions';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import type { SuggestionProps } from '@tiptap/suggestion';
import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type Ref,
} from 'react';
import {
  ADF_BLOCK,
  ADF_INLINE,
  ADF_MARK,
  ISSUE_TAG,
  type RichNode,
} from '../../shared/rich-text';
import { proseMentionClass } from './Prose';
import { testAttrs, type TestId } from './testId';
import styles from './RichTextEditor.module.css';
import { MentionList } from './MentionList';
import type { Person } from '../../shared/data/models';

/** Someone `@` can mention. */
export type MentionCandidate = Person;

/** The `@` list while it's open: what to draw, and how to pick. */
export interface MentionListState {
  items: MentionCandidate[];
  selected: number;
  /** Where the `@` is, in window coordinates. */
  at: { left: number; top: number; bottom: number };
  pick: (index: number) => void;
  /** The pointer over a row: it becomes the pick. */
  hover: (index: number) => void;
}

export interface RichTextEditorHandle {
  focus: () => void;
  /** Replaces the content (after a send: empty). Focus stays where it is. */
  setContent: (doc: RichNode) => void;
  /** The caret's line up to the caret (what was just typed). */
  textBeforeCaret: () => string;
  /**
   * Removes the characters just before the caret (the `@` that opened a
   * menu). Focus stays where it is, so the menu keeps it.
   */
  deleteBeforeCaret: (count: number) => void;
  /**
   * Mentions the person, unless the text already does (a reply): at the end
   * of the text, focused; or, `first`, before it, the caret staying put.
   */
  mention: (person: { id: string; name: string }, first?: boolean) => void;
  /** Inserts nodes at the caret, the editor focused (files, a `#` pick). */
  insertNodes: (nodes: RichNode[]) => void;
}

// A file's X, on hover: `handleClickOn` takes its block out of the text.
const REMOVE_FILE = 'data-adf-remove';
const removeButton = (adf: RichNode | null) =>
  adf?.type === 'mediaSingle' || adf?.type === 'mediaGroup'
    ? [
        [
          'button',
          {
            type: 'button',
            'data-testid': 'editor-remove-file',
            [REMOVE_FILE]: '',
            class: styles.remove,
            'aria-label': 'Remove file',
            title: 'Remove file',
          },
          '×',
        ] as const,
      ]
    : [];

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
        ...removeButton(adf),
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
      ...removeButton(adf),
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

// An issue tagged in the Assistant's box: `#PAY-12`, drawn as a mention.
const IssueTag = Node.create({
  name: ISSUE_TAG,
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes: () => ({
    key: {
      default: '',
      parseHTML: (element) => element.getAttribute('data-issue-tag') ?? '',
      renderHTML: (attrs) => ({ 'data-issue-tag': String(attrs.key) }),
    },
  }),
  parseHTML: () => [{ tag: 'span[data-issue-tag]' }],
  renderText: ({ node }) => `#${String(node.attrs.key)}`,
  renderHTML: ({ node, HTMLAttributes }) => [
    'span',
    mergeAttributes(HTMLAttributes, {
      'data-testid': 'issue-tag',
      class: proseMentionClass,
      contenteditable: 'false',
    }),
    `#${String(node.attrs.key)}`,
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
 * has a search; it draws the list (`MentionList`).
 */
export function RichTextEditor({
  testId,
  label,
  initial,
  placeholder,
  variant = 'editor',
  autoFocus,
  disabled,
  editorRef,
  onChange,
  onSubmit,
  submitOnEnter = false,
  onCancel,
  searchMentions,
  onFiles,
  imageOf,
}: {
  testId?: TestId;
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
  /** Enter submits (Shift+Enter: a new line), as a chat's box; else ⌘↵ only. */
  submitOnEnter?: boolean;
  onCancel?: () => void;
  /** Who `@` finds; the editor draws them in its `MentionList`. */
  searchMentions?: (query: string) => Promise<MentionCandidate[]>;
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
    placeholder,
    onChange,
    onSubmit,
    submitOnEnter,
    onCancel,
    searchMentions,
    onFiles,
    imageOf,
  });
  latest.current = {
    placeholder,
    onChange,
    onSubmit,
    submitOnEnter,
    onCancel,
    searchMentions,
    onFiles,
    imageOf,
  };
  const listRef = useRef<MentionListState | null>(null);
  listRef.current = mentionList;
  const editor = useEditor({
    // Its base rules are in our CSS: an injected <style> breaks the CSP.
    injectCSS: false,
    editable: !disabled,
    autofocus: autoFocus ? 'end' : false,
    content: initial as JSONContent,
    extensions: [
      StarterKit.configure({
        link: { openOnClick: false, autolink: true },
      }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Placeholder.configure({
        placeholder: () => latest.current.placeholder ?? '',
      }),
      AdfBlock.configure({
        imageOf: (adf) => latest.current.imageOf?.(adf) ?? null,
      }),
      AdfInline,
      IssueTag,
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
            ed.chain()
              .focus()
              .insertContentAt(range, [
                {
                  type: 'mention',
                  attrs: { id: props.id, label: props.label },
                },
                { type: 'text', text: ' ' },
              ])
              .run();
          },
          render: () => {
            const show = (
              props: Pick<
                SuggestionProps<MentionCandidate, MentionNodeAttrs>,
                'items' | 'clientRect' | 'command'
              >,
            ) => {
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
                  if (person)
                    props.command({ id: person.id, label: person.name });
                },
                hover: (index) =>
                  setMentionList(
                    (shown) => shown && { ...shown, selected: index },
                  ),
              }));
            };
            return {
              onStart: show,
              onUpdate: show,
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
      attributes: {
        ...(testAttrs(testId, 'editor', label) as Record<string, string>),
        'aria-label': label,
        class: styles.content,
      },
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
      handleClickOn: (view, _pos, node, nodePos, event) => {
        const target = event.target as Element;
        if (!view.editable || !target.closest(`[${REMOVE_FILE}]`)) return false;
        view.dispatch(view.state.tr.delete(nodePos, nodePos + node.nodeSize));
        return true;
      },
      handleKeyDown: (_view, event) => {
        if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
          event.preventDefault();
          latest.current.onSubmit?.();
          return true;
        }
        // A chat's box: Enter asks (an open mention list picks first).
        if (
          event.key === 'Enter' &&
          latest.current.submitOnEnter &&
          !event.shiftKey &&
          !event.altKey &&
          !event.isComposing &&
          !listRef.current
        ) {
          event.preventDefault();
          latest.current.onSubmit?.();
          return true;
        }
        // An open mention list takes Esc first (its plugin's own key).
        if (
          event.key === 'Escape' &&
          latest.current.onCancel &&
          !listRef.current
        ) {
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

  // Placeholders are decorations: an empty transaction draws the new one.
  useEffect(() => {
    if (editor) editor.view.dispatch(editor.state.tr);
  }, [editor, placeholder]);

  useImperativeHandle(
    editorRef,
    (): RichTextEditorHandle => ({
      focus: () => editor?.commands.focus('end'),
      setContent: (doc) =>
        (editor as Editor | null)?.commands.setContent(doc as JSONContent),
      textBeforeCaret: () => {
        if (!editor) return '';
        const { $from } = editor.state.selection;
        return $from.parent.textBetween(0, $from.parentOffset, '\n', ' ');
      },
      deleteBeforeCaret: (count) => {
        if (!editor) return;
        const { from } = editor.state.selection;
        editor.commands.deleteRange({
          from: Math.max(0, from - count),
          to: from,
        });
      },
      insertNodes: (nodes) =>
        editor
          ?.chain()
          .focus()
          .insertContent(nodes as JSONContent[])
          .run(),
      mention: ({ id, name }, first) => {
        if (!editor) return;
        if (!first) editor.commands.focus('end');
        let named = false;
        editor.state.doc.descendants((node) => {
          named ||= node.type.name === 'mention' && node.attrs.id === id;
        });
        if (named) return;
        const person = [
          { type: 'mention', attrs: { id, label: name } },
          { type: 'text', text: ' ' },
        ];
        if (first) {
          const inText = editor.state.doc.firstChild?.isTextblock;
          editor.commands.insertContentAt(inText ? 1 : 0, person, {
            updateSelection: false,
          });
          return;
        }
        const { $from } = editor.state.selection;
        const before = $from.parent.textBetween(
          0,
          $from.parentOffset,
          '\n',
          ' ',
        );
        editor.commands.insertContent([
          ...(before && !before.endsWith(' ')
            ? [{ type: 'text', text: ' ' }]
            : []),
          ...person,
        ]);
      },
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
      {mentionList && <MentionList list={mentionList} />}
    </div>
  );
}
