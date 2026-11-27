import { describe, expect, it } from 'vitest';
import { axOutline, keyStroke, type AxNode } from '../page-snapshot';

const node = (
  nodeId: string,
  role: string,
  name: string,
  childIds: string[] = [],
  more: Partial<AxNode> = {},
): AxNode => ({
  nodeId,
  role: { value: role },
  name: { value: name },
  childIds,
  backendDOMNodeId: Number(nodeId) + 100,
  ...more,
});

describe('a page’s outline', () => {
  const tree = [
    node('1', 'RootWebArea', 'Booking', ['2', '5']),
    node('2', 'generic', '', ['3', '4']),
    node('3', 'heading', 'Book a room'),
    node('4', 'textbox', 'Name', [], {
      value: { value: 'Ana' },
      properties: [{ name: 'required', value: { value: true } }],
    }),
    node('5', 'button', 'Book', [], {
      properties: [{ name: 'disabled', value: { value: true } }],
    }),
    node('6', 'button', 'Hidden', [], { ignored: true }),
  ];

  it('is a line per element that means something, each with its ref', () => {
    expect(axOutline(tree).outline).toBe(
      [
        '- heading "Book a room" [ref=103]',
        '- textbox "Name" = "Ana" (required) [ref=104]',
        '- button "Book" (disabled) [ref=105]',
      ].join('\n'),
    );
  });

  it('indents an element’s children under it, and cuts what runs long', () => {
    const nested = [
      node('1', 'list', 'Rooms', ['2']),
      node('2', 'listitem', 'Room 1', ['3']),
      node('3', 'StaticText', 'Sea view'),
    ];
    expect(axOutline(nested).outline).toBe(
      '- list "Rooms" [ref=101]\n  - listitem "Room 1" [ref=102]\n    - text "Sea view"',
    );
    expect(axOutline(nested, 30)).toEqual({
      outline: '- list "Rooms" [ref=101]',
      cut: true,
    });
  });
});

describe('a key to press', () => {
  it('is a named key or one character', () => {
    expect(keyStroke('Enter')).toEqual({
      key: 'Enter',
      code: 'Enter',
      keyCode: 13,
      text: '\r',
    });
    expect(keyStroke('a')).toMatchObject({ key: 'a', code: 'KeyA', text: 'a' });
    expect(keyStroke('Space')?.key).toBe(' ');
    expect(keyStroke('Hyper')).toBeNull();
  });
});
