import { describe, expect, it } from 'vitest';
import { Separator } from './Separator.ts';
import { findNextIndex, isSelectable, normalizeChoices, type Choice } from './choices.ts';

describe('isSelectable', () => {
  it('accepts enabled choices and rejects undefined, separators, and disabled choices', () => {
    const [enabled, disabledBool, disabledReason] = normalizeChoices([
      'a',
      { value: 'a', disabled: true },
      { value: 'a', disabled: 'out of stock' },
    ]);
    const withoutDisabled = { value: 'a', name: 'plain' };

    expect(isSelectable(enabled)).toBe(true);
    expect(isSelectable(withoutDisabled)).toBe(true);
    expect(isSelectable(undefined)).toBe(false);
    expect(isSelectable(new Separator())).toBe(false);
    expect(isSelectable(disabledBool)).toBe(false);
    expect(isSelectable(disabledReason)).toBe(false);
  });
});

describe('normalizeChoices', () => {
  it('normalizes bare values using String(value) for name and short', () => {
    expect(normalizeChoices(['apple', 42, null, { name: 'no value' }])).toEqual([
      {
        value: 'apple',
        name: 'apple',
        short: 'apple',
        disabled: false,
      },
      {
        value: 42,
        name: '42',
        short: '42',
        disabled: false,
      },
      {
        value: null,
        name: 'null',
        short: 'null',
        disabled: false,
      },
      {
        value: { name: 'no value' },
        name: '[object Object]',
        short: '[object Object]',
        disabled: false,
      },
    ]);
  });

  it('normalizes choice objects with defaults and explicit display metadata', () => {
    expect(normalizeChoices([{ value: 1 }])).toEqual([
      {
        value: 1,
        name: '1',
        short: '1',
        disabled: false,
      },
    ]);

    expect(
      normalizeChoices([
        {
          value: 'ts',
          name: 'TypeScript',
          short: 'TS',
          description: 'Typed JS',
          disabled: 'unavailable',
        },
        { value: 'a', name: 'Alpha', disabled: true },
      ]),
    ).toEqual([
      {
        value: 'ts',
        name: 'TypeScript',
        short: 'TS',
        description: 'Typed JS',
        disabled: 'unavailable',
      },
      {
        value: 'a',
        name: 'Alpha',
        short: 'Alpha',
        disabled: true,
      },
    ]);
  });

  it('omits empty descriptions and does not copy unknown properties', () => {
    const raw = { value: 'a', description: '', extra: 'ignored' };
    const [result] = normalizeChoices([raw]);

    expect(result).toEqual({
      value: 'a',
      name: 'a',
      short: 'a',
      disabled: false,
    });
    expect(result && 'description' in result).toBe(false);
    expect(result && 'extra' in result).toBe(false);
  });

  it('normalizes mixed bare values, choice objects, and preserves separators', () => {
    const sep = new Separator('---');
    const result = normalizeChoices([
      'a',
      sep,
      { value: 'b', name: 'Bravo', disabled: true },
    ]);

    expect(result[0]).toEqual({
      value: 'a',
      name: 'a',
      short: 'a',
      disabled: false,
    });
    expect(result[1]).toBe(sep);
    expect(result[2]).toEqual({
      value: 'b',
      name: 'Bravo',
      short: 'Bravo',
      disabled: true,
    });
  });

  it('passes raw choice objects, undefined for bare values, and non-separator indices to extend', () => {
    type KeyedChoice = Choice<string> & { key?: string };
    const sep = new Separator();

    const result = normalizeChoices(
      [sep, 'first', sep, { value: 'second', key: 's' }, 'third'],
      (choice, raw: KeyedChoice | undefined, index) => ({
        ...choice,
        key: raw?.key ?? String(index + 1),
      }),
    );

    expect(result[0]).toBe(sep);
    expect(result[1]).toEqual({
      value: 'first',
      name: 'first',
      short: 'first',
      disabled: false,
      key: '1',
    });
    expect(result[2]).toBe(sep);
    expect(result[3]).toEqual({
      value: 'second',
      name: 'second',
      short: 'second',
      disabled: false,
      key: 's',
    });
    expect(result[4]).toEqual({
      value: 'third',
      name: 'third',
      short: 'third',
      disabled: false,
      key: '3',
    });
  });
});

describe('findNextIndex', () => {
  const items = normalizeChoices([
    new Separator(),
    'a',
    new Separator(),
    { value: 'b', disabled: true },
    'c',
    new Separator(),
  ]);

  it('wraps around and skips separators and disabled choices by default (loop: true)', () => {
    expect(findNextIndex(items, 1, 1)).toBe(4);
    expect(findNextIndex(items, 4, 1)).toBe(1);
    expect(findNextIndex(items, 1, -1)).toBe(4);
    expect(findNextIndex(items, 4, -1)).toBe(1);
  });

  it('stops at the edges when loop is false', () => {
    expect(findNextIndex(items, 1, -1, { loop: false })).toBe(1);
    expect(findNextIndex(items, 4, 1, { loop: false })).toBe(4);
    expect(findNextIndex(items, 1, 1, { loop: false })).toBe(4);
    expect(findNextIndex(items, 4, -1, { loop: false })).toBe(1);
  });

  it('handles active = -1 cleanly for both directions', () => {
    expect(findNextIndex(items, -1, 1, { loop: true })).toBe(1);
    expect(findNextIndex(items, -1, -1, { loop: true })).toBe(4);
    expect(findNextIndex(items, -1, 1, { loop: false })).toBe(1);
    expect(findNextIndex(items, -1, -1, { loop: false })).toBe(-1);
  });

  it('returns -1 on empty lists without looping infinitely', () => {
    expect(findNextIndex([], 0, 1, { loop: true })).toBe(-1);
    expect(findNextIndex([], 0, -1, { loop: false })).toBe(-1);
    expect(findNextIndex([], -1, 1, { loop: false })).toBe(-1);
  });

  it('terminates when every item is a separator or disabled', () => {
    const onlySeparators = [new Separator(), new Separator()];
    expect(findNextIndex(onlySeparators, 0, 1, { loop: true })).toBe(-1);
    expect(findNextIndex(onlySeparators, 0, 1, { loop: false })).toBe(0);

    const allDisabled = normalizeChoices([
      { value: 'a', disabled: true },
      { value: 'b', disabled: 'locked' },
    ]);
    expect(findNextIndex(allDisabled, 0, 1, { loop: true })).toBe(-1);
    expect(findNextIndex(allDisabled, -1, 1, { loop: false })).toBe(-1);
    expect(findNextIndex(allDisabled, 0, 1, { loop: false })).toBe(0);
  });
});
