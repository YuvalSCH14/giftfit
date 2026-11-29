// Poker chip scanner: chip colours, values and totals, shared by the app and the API.

export const CHIP_COLORS = {
  white: { label: 'לבן', swatch: '#f4f1ea' },
  red: { label: 'אדום', swatch: '#b3262e' },
  blue: { label: 'כחול', swatch: '#1f4fa3' },
  green: { label: 'ירוק', swatch: '#2e9c6e' },
  black: { label: 'שחור', swatch: '#222222' },
  purple: { label: 'סגול', swatch: '#6b3fa0' },
  yellow: { label: 'צהוב', swatch: '#f2c230' },
  orange: { label: 'כתום', swatch: '#e8772e' },
  pink: { label: 'ורוד', swatch: '#e57aa6' },
  gray: { label: 'אפור', swatch: '#8d8d8d' },
  brown: { label: 'חום', swatch: '#7a4a2a' },
} as const;

export type ChipColor = keyof typeof CHIP_COLORS;

export const isChipColor = (value: unknown): value is ChipColor => typeof value === 'string' && Object.prototype.hasOwnProperty.call(CHIP_COLORS, value);

/** What one chip of a colour is worth in this game. */
export interface ChipValue {
  color: ChipColor;
  value: number;
}

export const DEFAULT_CHIP_VALUES: ChipValue[] = [
  { color: 'black', value: 100 },
  { color: 'green', value: 25 },
  { color: 'red', value: 5 },
];

export const MAX_CHIP_VALUE = 1_000_000;

/** One colour inside one stack, as the scanner saw it. */
export interface StackPart {
  /** Which stack, in words, e.g. "ערימה 1 (משמאל)". */
  stack: string;
  color: ChipColor;
  count: number;
}

export interface ChipScan {
  stacks: StackPart[];
  /** Chips per colour across all stacks. */
  counts: Partial<Record<ChipColor, number>>;
  /** Chips in colours the game has no value for, described in words. */
  unlisted: { color: string; count: number }[];
  /** Anything the scanner was unsure about; empty when nothing needs flagging. */
  note: string;
}

/** Checks the chip values sent to the API: 1–11 distinct colours, each with a positive value. */
export function parseChipValues(raw: unknown): { values: ChipValue[] } | { error: string } {
  if (!Array.isArray(raw) || raw.length === 0) return { error: 'צריך להגדיר לפחות צבע צ׳יפ אחד ואת הערך שלו.' };
  if (raw.length > Object.keys(CHIP_COLORS).length) return { error: 'יותר מדי צבעים.' };
  const values: ChipValue[] = [];
  for (const item of raw) {
    const color = typeof item === 'object' && item !== null ? (item as Record<string, unknown>).color : undefined;
    const value = typeof item === 'object' && item !== null ? (item as Record<string, unknown>).value : undefined;
    if (!isChipColor(color)) return { error: 'אחד הצבעים לא מוכר.' };
    if (values.some((v) => v.color === color)) return { error: `הצבע ${CHIP_COLORS[color].label} מופיע פעמיים.` };
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > MAX_CHIP_VALUE) {
      return { error: `צריך ערך חיובי לצ׳יפ ה${CHIP_COLORS[color].label}.` };
    }
    values.push({ color, value });
  }
  return { values };
}

/** Adds up the stack parts per colour, keeping only the colours in the game. */
export function countByColor(stacks: StackPart[], colors: ChipColor[]): Partial<Record<ChipColor, number>> {
  const counts: Partial<Record<ChipColor, number>> = {};
  for (const color of colors) counts[color] = 0;
  for (const part of stacks) {
    if (part.color in counts) counts[part.color] = (counts[part.color] ?? 0) + part.count;
  }
  return counts;
}

export function chipTotal(values: ChipValue[], counts: Partial<Record<ChipColor, number>>): number {
  return values.reduce((sum, { color, value }) => sum + value * (counts[color] ?? 0), 0);
}

/** "1,665" with Hebrew-locale grouping; up to two decimals for values like 0.5. */
export const formatPoints = (points: number) => points.toLocaleString('he-IL', { maximumFractionDigits: 2 });
