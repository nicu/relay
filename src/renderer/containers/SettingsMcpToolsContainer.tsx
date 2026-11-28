import { useState } from 'react';
import {
  MCP_OTHER_GROUP,
  MCP_TOOL_GROUPS,
  mcpToolGroup,
  type McpToolInfo,
} from '../../shared/mcp';
import { groupKey } from '../../shared/tree';
import { runCommand } from '../hooks/useCommands';
import { useChecklistSearch } from '../hooks/useChecklistSearch';
import { usePersistentState } from '../hooks/usePersistentState';
import { useStore } from '../hooks/useStore';
import { useTokenPx } from '../hooks/useTokenPx';
import { ChecklistPresenter } from '../presenters/ChecklistPresenter';
import { GroupHeaderPresenter } from '../presenters/GroupHeaderPresenter';
import { McpToolRowPresenter } from '../presenters/McpToolRowPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { Switch } from '../primitives';
import { VirtualTreeContainer, type TreeNode } from './VirtualTreeContainer';

type Row =
  | { kind: 'group'; title: string; names: string[]; on: number }
  | { kind: 'tool'; tool: McpToolInfo };

const TITLES = [
  ...MCP_TOOL_GROUPS.map((group) => group.title),
  MCP_OTHER_GROUP,
];

/** What it does, on the right (the tool's mode): who gets it, whether it asks. */
const MODE_NOTE: Record<McpToolInfo['mode'], string | undefined> = {
  read: undefined,
  draft: 'draft',
  local: 'changes Relay',
  setup: 'changes setup',
  jira: 'changes Jira',
  external: 'acts on pages',
  browser: 'acts in your browser',
};

/**
 * The tools the Assistant and MCP clients get (store `mcp.status`), by
 * feature, as a grouped outline like My work's, under a search (Settings ›
 * Access › Choose tools…). A tool's switch or Space on it, a feature's switch or Space on its
 * header, All and None change preference `disabledTools` at once; it
 * lists the off ones, so a tool added later starts on.
 */
export function SettingsMcpToolsContainer({
  disabled,
}: {
  disabled: string[];
}) {
  const { tools } = useStore('mcp.status');
  const { shows, search, list } = useChecklistSearch();
  const rowHeight = useTokenPx('--list-row-h');
  const headerHeight = useTokenPx('--group-header-h');
  const [collapsed, setCollapsed] = usePersistentState<string[]>(
    'relay.settings.mcpTools.collapsed',
    [],
  );
  const [selection, setSelection] = useState<ReadonlySet<string>>(new Set());
  const off = new Set(disabled);

  const shown = tools.filter((tool) =>
    shows(tool.name, tool.summary, mcpToolGroup(tool.name)),
  );
  const roots: TreeNode<Row>[] = TITLES.flatMap((title) => {
    const members = shown.filter((tool) => mcpToolGroup(tool.name) === title);
    if (members.length === 0) return [];
    return [
      {
        key: groupKey(title),
        item: {
          kind: 'group' as const,
          title,
          names: members.map((tool) => tool.name),
          on: members.filter((tool) => !off.has(tool.name)).length,
        },
        children: members.map((tool) => ({
          key: tool.name,
          item: { kind: 'tool' as const, tool },
        })),
      },
    ];
  });
  const expanded = new Set(
    roots.map((root) => root.key).filter((key) => !collapsed.includes(key)),
  );

  const save = (next: Set<string>) =>
    void runCommand('settings.set', {
      key: 'disabledTools',
      value: [...next].sort(),
    });
  /** Turns these on or off, the others as they are. */
  const set = (names: string[], on: boolean) => {
    const next = new Set(off);
    for (const name of names)
      if (on) next.delete(name);
      else next.add(name);
    save(next);
  };
  // A feature all on turns off; anything else turns all of it on.
  const toggle = (row: Row) =>
    row.kind === 'group'
      ? set(row.names, row.on < row.names.length)
      : set([row.tool.name], off.has(row.tool.name));

  const count = tools.filter((tool) => !off.has(tool.name)).length;

  return (
    <ChecklistPresenter
      searchLabel="Search tools"
      search={search}
      list={
        <VirtualTreeContainer<Row>
          roots={roots}
          expanded={expanded}
          onExpandedChange={(next) =>
            setCollapsed([
              // Features the search hides keep their fold.
              ...collapsed.filter(
                (key) => !roots.some((root) => root.key === key),
              ),
              ...roots.filter((r) => !next.has(r.key)).map((r) => r.key),
            ])
          }
          rowSize={(row) => (row.kind === 'group' ? headerHeight : rowHeight)}
          isSelectable={(row) => row.kind === 'tool'}
          getLabel={(row) => (row.kind === 'group' ? row.title : row.tool.name)}
          selection={selection}
          onSelectionChange={setSelection}
          multiple={false}
          label="Tools"
          stickyRoots
          outerScroll
          handleRef={list.handleRef}
          onKeyDown={(event, row) => {
            if (!row || event.metaKey || event.ctrlKey || event.altKey) {
              return false;
            }
            if (event.key === ' ') {
              event.preventDefault();
              toggle(row);
              return true;
            }
            return false;
          }}
          empty={
            <MessagePresenter
              title={`No tools match “${search.value.trim()}”`}
            />
          }
          renderItem={(row, state) => {
            if (row.kind === 'tool') {
              return (
                <McpToolRowPresenter
                  name={row.tool.name}
                  summary={row.tool.summary}
                  mode={MODE_NOTE[row.tool.mode]}
                  on={!off.has(row.tool.name)}
                  onToggle={() => toggle(row)}
                  selected={state.selected}
                  focused={state.focused}
                />
              );
            }
            const allOn = row.on === row.names.length;
            return (
              <GroupHeaderPresenter
                title={row.title}
                count={`${row.on} of ${row.names.length}`}
                trail={
                  <span onMouseDown={(event) => event.stopPropagation()}>
                    <Switch
                      checked={allOn}
                      label={`${row.title}: ${allOn ? 'on' : 'off'}`}
                      onChange={() => toggle(row)}
                    />
                  </span>
                }
                expanded={state.expanded}
                focused={state.focused}
              />
            );
          }}
        />
      }
      count={`${count} of ${tools.length} tools on`}
      onAll={() =>
        set(
          shown.map((tool) => tool.name),
          true,
        )
      }
      onNone={() =>
        set(
          shown.map((tool) => tool.name),
          false,
        )
      }
    />
  );
}
