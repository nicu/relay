import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { expectEveryControlHasTestId } from '../../../test/testIds';
import {
  Button,
  Checkbox,
  Chip,
  ColorDot,
  CheckGroup,
  CheckPresets,
  CheckRow,
  FilterChip,
  FloatingBarButton,
  FoldButton,
  FragInput,
  FragPart,
  FragRemove,
  GhostButton,
  InlineInput,
  InlineInputArea,
  InlineInputText,
  IssueLink,
  ListRow,
  MenuButton,
  NavRow,
  PaletteInput,
  PaletteItem,
  PanelTabs,
  Pressable,
  PropChip,
  RailSection,
  RailField,
  ResizeHandle,
  RoundButton,
  SearchField,
  Segmented,
  SeedPicker,
  ShortcutKeys,
  SideRow,
  StarterCard,
  Switch,
  TextField,
  Toast,
  ToolButton,
  deriveTestId,
  testAttrs,
  testPart,
} from '..';

const noop = () => undefined;

describe('deriveTestId', () => {
  it('is the kind and the name in kebab case', () => {
    expect(deriveTestId('button', 'Mark as Done')).toBe('button-mark-as-done');
    expect(deriveTestId('button', 'Pin…  now!')).toBe('button-pin-now');
    expect(deriveTestId('tab', 'inProgress')).toBe('tab-in-progress');
  });

  it('reads the words out of nodes', () => {
    expect(
      deriveTestId(
        'button',
        <>
          <b>Mark</b> as done
        </>,
      ),
    ).toBe('button-mark-as-done');
  });

  it('is the kind alone with no words to go on', () => {
    expect(deriveTestId('button')).toBe('button');
    expect(deriveTestId('button', '⌘')).toBe('button');
  });
});

describe('testAttrs', () => {
  it('prefers the id it is given', () => {
    expect(testAttrs('issue-row', 'list-row')).toEqual({
      'data-testid': 'issue-row',
    });
  });

  it('carries what identifies a row', () => {
    expect(testAttrs({ id: 'issue-row', 'data-issue-key': 'ONE-12' })).toEqual({
      'data-testid': 'issue-row',
      'data-issue-key': 'ONE-12',
    });
  });

  it('sets nothing without an id or a kind', () => {
    expect(testAttrs(undefined)).toEqual({});
  });
});

describe('testPart', () => {
  it('adds to an id, whichever its form', () => {
    expect(testPart('issue-row', 'check')).toBe('issue-row-check');
    expect(testPart({ id: 'issue-row' }, 'Open All')).toBe(
      'issue-row-open-all',
    );
    expect(testPart(undefined, 'check')).toBeUndefined();
  });
});

describe('primitives', () => {
  it('passes an explicit id through', () => {
    render(<Button testId="issue-done">Done</Button>);
    expect(screen.getByTestId('issue-done')).toHaveTextContent('Done');
  });

  it('derives one from the accessible name', () => {
    render(<ToolButton icon="close" label="Mark as Done" />);
    expect(screen.getByTestId('button-mark-as-done')).toBeInTheDocument();
  });

  it('gives every option the group’s id', () => {
    render(
      <Segmented
        testId="inbox-filter"
        label="Show"
        value="all"
        options={[
          { value: 'all', label: 'All' },
          { value: 'unread', label: 'Unread' },
        ]}
        onChange={noop}
      />,
    );
    expect(screen.getByTestId('inbox-filter-unread')).toHaveAttribute(
      'aria-checked',
      'false',
    );
  });

  it('keeps a row’s data on the row, and its parts findable', () => {
    render(
      <ListRow
        testId={{ id: 'issue-row', 'data-issue-key': 'ONE-12' }}
        tone="entry"
        lead={{
          unread: false,
          checked: false,
          picking: false,
          onToggleCheck: noop,
        }}
      >
        Title
      </ListRow>,
    );
    expect(screen.getByTestId('issue-row')).toHaveAttribute(
      'data-issue-key',
      'ONE-12',
    );
    expect(screen.getByTestId('issue-row-check')).toBeInTheDocument();
  });

  it('never leaves a control without an id, unnamed by its caller', () => {
    const { container } = render(
      <>
        <Button>Save</Button>
        <GhostButton label="View" />
        <ToolButton icon="close" label="Close" />
        <RoundButton icon="round-close" label="Close" />
        <MenuButton label="More" onMenu={noop} />
        <Pressable onClick={noop}>Open</Pressable>
        <Switch checked={false} label="On" onChange={noop} />
        <Checkbox checked={false} onChange={noop}>
          Pick
        </Checkbox>
        <Chip selected={false} onToggle={noop}>
          Key
        </Chip>
        <ColorDot tone={1} label="Blue" selected={false} onSelect={noop} />
        <FoldButton onToggle={noop}>More</FoldButton>
        <FloatingBarButton label="Done" onClick={noop} />
        <NavRow label="Inbox" onSelect={noop} />
        <SideRow kind="issue" label="A" issueKey="ONE-1" onClose={noop} />
        <SideRow
          kind="heading"
          label="Open"
          actions={[{ label: 'Close all', onClick: noop }]}
        />
        <TextField label="Name" value="" onChange={noop} />
        <TextField label="Body" value="" onChange={noop} multiline />
        <InlineInput label="Name" value="" onChange={noop} />
        <InlineInputArea
          label="Title"
          value=""
          variant="title"
          onChange={noop}
        />
        <InlineInputText label="Title" value="" variant="title" onEdit={noop} />
        <SearchField label="Find" placeholder="" value="" onChange={noop} />
        <SearchField label="Open" placeholder="" onActivate={noop} />
        <FragPart onClick={noop}>Field</FragPart>
        <FragInput label="Days" value="" onChange={noop} />
        <FragRemove label="Remove" onClick={noop} />
        <FilterChip
          field="Status"
          op="is"
          value="Done"
          onValue={noop}
          removeLabel="Remove"
          onRemove={noop}
        />
        <PropChip onClick={noop} onRemove={noop}>
          High
        </PropChip>
        <PropChip onRemove={noop}>Low</PropChip>
        <PropChip onClick={noop}>Medium</PropChip>
        <PanelTabs
          label="Panel"
          value="a"
          tabs={[{ value: 'a', label: 'A' }]}
          onChange={noop}
        />
        <Segmented
          label="Show"
          value="a"
          options={[{ value: 'a', label: 'A' }]}
          onChange={noop}
        />
        <IssueLink
          issueKey="ONE-1"
          href=""
          onOpen={noop}
          onOpenInTab={noop}
          onOpenExternal={noop}
          onMenu={noop}
        />
        <PaletteInput
          label="Search"
          placeholder=""
          value=""
          listId="list"
          onChange={noop}
          onKeyDown={noop}
        />
        <PaletteItem
          id="row"
          label="Open"
          active={false}
          onPointerMove={noop}
          onSelect={noop}
        />
        <RailSection
          title="Links"
          actions={[{ label: 'Open all', onClick: noop }]}
        >
          <RailField label="Status" onClick={noop}>
            Done
          </RailField>
        </RailSection>
        <ResizeHandle
          label="Width"
          value={1}
          min={0}
          max={2}
          onPointerDown={noop}
          onKeyDown={noop}
          onDoubleClick={noop}
        />
        <SeedPicker label="Colour" value="#000000" onChange={noop} />
        <ShortcutKeys
          keys={[]}
          placeholder="None"
          label="Open"
          onClick={noop}
          onKeyDown={noop}
          onBlur={noop}
        />
        <StarterCard title="Summarise" detail="" onClick={noop} />
        <CheckGroup
          title="Jira"
          tag=""
          tone="safe"
          state="on"
          size=""
          onToggle={noop}
        >
          <CheckRow
            label="Issues"
            description=""
            size=""
            tone="safe"
            checked
            onChange={noop}
          />
        </CheckGroup>
        <CheckPresets
          label="Select"
          options={[{ label: 'All', on: true, onPick: noop }]}
        />
        <Toast
          message="Saved"
          actionLabel="Undo"
          onAction={noop}
          onDismiss={noop}
        />
      </>,
    );
    expectEveryControlHasTestId(container);
  });
});

describe('expectEveryControlHasTestId', () => {
  it('names the offenders', () => {
    const fail = vi.fn(() => {
      const { container } = render(<button aria-label="Unmarked" />);
      expectEveryControlHasTestId(container);
    });
    expect(fail).toThrow(/<button> "Unmarked"/);
  });
});
