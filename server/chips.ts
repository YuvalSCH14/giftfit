// Counts poker chips in a photo with Claude's vision. The API route in app.ts validates the input and limits usage.
import Anthropic from '@anthropic-ai/sdk';
import { countByColor, isChipColor, type ChipColor, type ChipScan, type StackPart } from '../src/chips';

export const SCAN_MEDIA_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type ScanMediaType = (typeof SCAN_MEDIA_TYPES)[number];

export interface ScanInput {
  /** Base64 image data, without a "data:" prefix. */
  image: string;
  mediaType: ScanMediaType;
  colors: ChipColor[];
}

export type ChipScanner = (input: ScanInput) => Promise<ChipScan>;

/** A scan that could not give a count; the message is shown to the user. */
export class ScanFailed extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

const UNREADABLE = 'לא הצלחנו לספור את התמונה הזו. נסו תמונה אחרת, מהצד ובתאורה טובה.';

const MODEL = 'claude-opus-5-5';
/** Vercel stops the function at 60 seconds (vercel.json); leave room to answer. */
const DEADLINE_MS = 55_000;

const SYSTEM = `You count poker chips in photos for a home poker game. The player photographs their chip stacks, usually from the side.

How to count:
- Work stack by stack, from left to right. A stack can hold more than one colour; report each colour in each stack separately.
- In each stack, count the chip edges one by one from the bottom up. Each chip is one band between two thin dark seams; the edge stripes of neighbouring chips are usually offset from each other, which helps tell them apart.
- Count every stack twice. If the two counts differ, look again until they agree.
- Count only the stacks the photo is about, in the foreground. Ignore chips far in the background that belong to other players.
- Do not guess chips you cannot see (hidden behind another stack or a hand). Mention them in the note instead.
- Chips whose colour is not in the game's list go in "unlisted", described by colour in Hebrew.

Write the "stack" labels and the "note" in Hebrew. Keep the note to one or two short sentences about anything uncertain, or leave it empty.`;

function schema(colors: ChipColor[]) {
  return {
    type: 'object',
    additionalProperties: false,
    required: ['stacks', 'unlisted', 'note'],
    properties: {
      stacks: {
        type: 'array',
        description: 'One entry per colour in each stack.',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['stack', 'color', 'count'],
          properties: {
            stack: { type: 'string', description: 'Which stack, in Hebrew, e.g. "ערימה 1 (משמאל)".' },
            color: { type: 'string', enum: colors },
            count: { type: 'integer' },
          },
        },
      },
      unlisted: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['color', 'count'],
          properties: { color: { type: 'string' }, count: { type: 'integer' } },
        },
      },
      note: { type: 'string' },
    },
  };
}

const MAX_PER_PART = 500;
const whole = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? Math.min(MAX_PER_PART, Math.max(0, Math.round(value))) : 0);
const text = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

/** Turns the model's JSON into a ChipScan, dropping anything malformed and colours outside the game. */
export function normalizeScan(raw: unknown, colors: ChipColor[]): ChipScan {
  const data = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const stacks: StackPart[] = (Array.isArray(data.stacks) ? data.stacks : [])
    .map((part: Record<string, unknown>) => ({ stack: text(part?.stack, 60), color: part?.color, count: whole(part?.count) }))
    .filter((part): part is StackPart => isChipColor(part.color) && colors.includes(part.color) && part.count > 0);
  const unlisted = (Array.isArray(data.unlisted) ? data.unlisted : [])
    .map((item: Record<string, unknown>) => ({ color: text(item?.color, 30), count: whole(item?.count) }))
    .filter((item) => item.color && item.count > 0);
  return { stacks, counts: countByColor(stacks, colors), unlisted, note: text(data.note, 300) };
}

export function createChipScanner(apiKey: string): ChipScanner {
  const client = new Anthropic({ apiKey });

  return async ({ image, mediaType, colors }) => {
    const names = colors.join(', ');
    let response: Anthropic.Beta.BetaMessage;
    try {
      response = await client.beta.messages.create(
        {
          model: MODEL,
          max_tokens: 16000,
          // Counting tight stacks needs care; thinking is adaptive by default on this model.
          output_config: { effort: 'high', format: { type: 'json_schema', schema: schema(colors) } },
          // If the model declines the request, the API retries it on its default fallback model.
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          system: SYSTEM,
          messages: [
            {
              role: 'user',
              content: [
                { type: 'image', source: { type: 'base64', media_type: mediaType, data: image } },
                { type: 'text', text: `Chip colours in this game: ${names}. Count the chips of each colour.` },
              ],
            },
          ],
        },
        { signal: AbortSignal.timeout(DEADLINE_MS) },
      );
    } catch (error) {
      if (error instanceof Anthropic.APIUserAbortError || error instanceof Anthropic.APIConnectionTimeoutError) {
        throw new ScanFailed(504, 'הספירה לקחה יותר מדי זמן. נסו שוב, אולי עם פחות ערימות בתמונה.');
      }
      if (error instanceof Anthropic.BadRequestError) {
        console.error('Chip scan rejected', error.message);
        throw new ScanFailed(422, UNREADABLE);
      }
      console.error('Chip scan failed', error);
      throw new ScanFailed(502, 'הסורק לא זמין כרגע. נסו שוב בעוד רגע.');
    }

    if (response.stop_reason === 'refusal') throw new ScanFailed(422, UNREADABLE);
    if (response.stop_reason === 'max_tokens') throw new ScanFailed(422, 'הספירה לא הסתיימה. נסו תמונה עם פחות ערימות.');
    const block = response.content.find((b) => b.type === 'text');
    try {
      return normalizeScan(JSON.parse(block?.type === 'text' ? block.text : ''), colors);
    } catch {
      throw new ScanFailed(422, UNREADABLE);
    }
  };
}
