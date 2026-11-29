import { describe, expect, it } from 'vitest';
import { normalizeScan } from '../server/chips';
import { chipTotal, countByColor, parseChipValues } from '../src/chips';

describe('chip values', () => {
  it('accepts distinct colours with positive values', () => {
    expect(parseChipValues([{ color: 'black', value: 100 }, { color: 'red', value: 0.5 }])).toEqual({
      values: [
        { color: 'black', value: 100 },
        { color: 'red', value: 0.5 },
      ],
    });
  });

  it('rejects empty lists, unknown or repeated colours and bad values', () => {
    expect(parseChipValues([])).toHaveProperty('error');
    expect(parseChipValues('black')).toHaveProperty('error');
    expect(parseChipValues([{ color: 'gold', value: 5 }])).toHaveProperty('error');
    expect(parseChipValues([{ color: 'toString', value: 5 }])).toHaveProperty('error');
    expect(parseChipValues([{ color: 'red', value: 5 }, { color: 'red', value: 10 }])).toHaveProperty('error');
    expect(parseChipValues([{ color: 'red', value: 0 }])).toHaveProperty('error');
    expect(parseChipValues([{ color: 'red', value: '5' }])).toHaveProperty('error');
  });
});

describe('totals', () => {
  it('adds stacks per colour and multiplies by value', () => {
    // The photo this feature started from: 3 black, 8 green and two red stacks of 16 and 17.
    const counts = countByColor(
      [
        { stack: 'ערימה 1', color: 'black', count: 3 },
        { stack: 'ערימה 1', color: 'green', count: 8 },
        { stack: 'ערימה 2', color: 'red', count: 16 },
        { stack: 'ערימה 3', color: 'red', count: 17 },
      ],
      ['black', 'green', 'red'],
    );
    expect(counts).toEqual({ black: 3, green: 8, red: 33 });
    const values = [
      { color: 'black' as const, value: 100 },
      { color: 'green' as const, value: 25 },
      { color: 'red' as const, value: 5 },
    ];
    expect(chipTotal(values, counts)).toBe(665);
  });

  it('counts a colour with no chips as zero', () => {
    expect(countByColor([], ['blue'])).toEqual({ blue: 0 });
    expect(chipTotal([{ color: 'blue', value: 50 }], {})).toBe(0);
  });
});

describe('normalizeScan', () => {
  it('keeps valid parts of the game colours and drops the rest', () => {
    const scan = normalizeScan(
      {
        stacks: [
          { stack: 'ערימה 1', color: 'red', count: 16 },
          { stack: 'ערימה 2', color: 'red', count: 16.6 },
          { stack: 'ערימה 3', color: 'blue', count: 4 },
          { stack: 'ערימה 4', color: 'green', count: -2 },
          null,
        ],
        unlisted: [{ color: 'כחול', count: 4 }, { color: '', count: 2 }],
        note: '  ערימה אחת מוסתרת חלקית  ',
      },
      ['red', 'green'],
    );
    expect(scan.stacks).toEqual([
      { stack: 'ערימה 1', color: 'red', count: 16 },
      { stack: 'ערימה 2', color: 'red', count: 17 },
    ]);
    expect(scan.counts).toEqual({ red: 33, green: 0 });
    expect(scan.unlisted).toEqual([{ color: 'כחול', count: 4 }]);
    expect(scan.note).toBe('ערימה אחת מוסתרת חלקית');
  });

  it('survives a reply that is not an object', () => {
    expect(normalizeScan('oops', ['red'])).toEqual({ stacks: [], counts: { red: 0 }, unlisted: [], note: '' });
  });
});
