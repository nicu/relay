import { describe, expect, it } from 'vitest';
import { isEqual } from '../equal';

describe('isEqual', () => {
  it('ignores key order', () => {
    expect(
      isEqual(
        { a: 1, b: [1, { c: 2, d: 3 }] },
        { b: [1, { d: 3, c: 2 }], a: 1 },
      ),
    ).toBe(true);
  });

  it('takes a key set to undefined as no key, as storing it does', () => {
    expect(isEqual({ x: undefined }, {})).toBe(true);
    expect(isEqual({}, { x: undefined, y: 1 })).toBe(false);
    expect(isEqual({ x: undefined }, { x: null })).toBe(false);
  });

  it('tells NaN from null, and null from undefined', () => {
    expect(isEqual(NaN, null)).toBe(false);
    expect(isEqual(NaN, NaN)).toBe(true);
    expect(isEqual(null, undefined)).toBe(false);
    expect(isEqual([null], [undefined])).toBe(false);
  });

  it('compares arrays in order and by length', () => {
    expect(isEqual([1, 2], [2, 1])).toBe(false);
    expect(isEqual([1], [1, 1])).toBe(false);
    expect(isEqual([], {})).toBe(false);
  });

  it('compares dates by time', () => {
    expect(isEqual(new Date(5), new Date(5))).toBe(true);
    expect(isEqual(new Date(5), new Date(6))).toBe(false);
    expect(isEqual(new Date(5), {})).toBe(false);
  });

  it('tells primitives apart', () => {
    expect(isEqual(1, '1')).toBe(false);
    expect(isEqual('a', 'a')).toBe(true);
    expect(isEqual({ a: 1 }, null)).toBe(false);
  });
});
