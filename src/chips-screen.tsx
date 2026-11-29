// Poker chip scanner: photograph chip stacks, Claude counts them, the app adds up the points.
import { useEffect, useId, useState, type ChangeEvent } from 'react';
import {
  CHIP_COLORS,
  DEFAULT_CHIP_VALUES,
  chipTotal,
  formatPoints,
  parseChipValues,
  type ChipColor,
  type ChipScan,
  type ChipValue,
} from './chips';
import { BottomNav, PrimaryButton } from './components';
import { api, errorText, useApp } from './state';
import { navigate } from './storage';

const VALUES_KEY = 'giftfit:chip-values';
/** Longest side of the photo sent for counting; enough detail for thin chip edges. */
const MAX_SIDE = 2000;
/** Stays under the API's 4,000,000-character limit with room to spare. */
const MAX_BASE64 = 3_500_000;

interface Row {
  color: ChipColor;
  /** As typed, so a half-typed value stays editable. */
  value: string;
}

function loadRows(): Row[] {
  try {
    const parsed = parseChipValues(JSON.parse(window.localStorage.getItem(VALUES_KEY) ?? 'null'));
    if ('values' in parsed) return parsed.values.map((v) => ({ color: v.color, value: String(v.value) }));
  } catch {
    // Storage unavailable or unreadable: start from the defaults.
  }
  return DEFAULT_CHIP_VALUES.map((v) => ({ color: v.color, value: String(v.value) }));
}

function saveValues(values: ChipValue[]) {
  try {
    window.localStorage.setItem(VALUES_KEY, JSON.stringify(values));
  } catch {
    // Private mode: the values last for this visit only.
  }
}

const toValues = (rows: Row[]) => parseChipValues(rows.map((row) => ({ color: row.color, value: Number(row.value.trim().replace(',', '.')) || 0 })));

interface Photo {
  data: string;
  preview: string;
}

const blobToBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

/** Shrinks the photo to MAX_SIDE, upright, as JPEG. */
async function preparePhoto(file: File): Promise<Photo> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  for (const quality of [0.88, 0.75, 0.6]) {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (!blob) break;
    const data = await blobToBase64(blob);
    if (data.length <= MAX_BASE64) return { data, preview: URL.createObjectURL(blob) };
  }
  throw new Error('photo too large');
}

function Swatch({ color }: { color: ChipColor }) {
  return <span className="chip-swatch" style={{ background: CHIP_COLORS[color].swatch }} aria-hidden="true" />;
}

function ValueRows({ rows, onChange }: { rows: Row[]; onChange: (rows: Row[]) => void }) {
  const id = useId();
  const used = rows.map((row) => row.color);
  const free = (Object.keys(CHIP_COLORS) as ChipColor[]).filter((color) => !used.includes(color));
  const update = (index: number, patch: Partial<Row>) => onChange(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  return (
    <fieldset className="chip-values">
      <legend>כמה שווה כל צבע</legend>
      {rows.map((row, index) => (
        <div className="chip-value-row" key={row.color}>
          <Swatch color={row.color} />
          <label className="visually-hidden" htmlFor={`${id}-color-${index}`}>
            צבע
          </label>
          <select id={`${id}-color-${index}`} value={row.color} onChange={(event) => update(index, { color: event.target.value as ChipColor })}>
            {(Object.keys(CHIP_COLORS) as ChipColor[])
              .filter((color) => color === row.color || !used.includes(color))
              .map((color) => (
                <option key={color} value={color}>
                  {CHIP_COLORS[color].label}
                </option>
              ))}
          </select>
          <label className="visually-hidden" htmlFor={`${id}-value-${index}`}>
            ערך של צ׳יפ {CHIP_COLORS[row.color].label}
          </label>
          <input
            id={`${id}-value-${index}`}
            inputMode="decimal"
            dir="ltr"
            value={row.value}
            onChange={(event) => update(index, { value: event.target.value })}
          />
          <button
            type="button"
            className="chip-remove"
            aria-label={`הסרת הצבע ${CHIP_COLORS[row.color].label}`}
            disabled={rows.length === 1}
            onClick={() => onChange(rows.filter((_, i) => i !== index))}
          >
            ✕
          </button>
        </div>
      ))}
      {free.length > 0 && (
        <button type="button" className="chip-button" onClick={() => onChange([...rows, { color: free[0], value: '' }])}>
          + הוספת צבע
        </button>
      )}
    </fieldset>
  );
}

function Result({ scan, values, counts, onCount }: { scan: ChipScan; values: ChipValue[]; counts: Partial<Record<ChipColor, number>>; onCount: (color: ChipColor, count: number) => void }) {
  const total = chipTotal(values, counts);
  const stacks = [...new Set(scan.stacks.map((part) => part.stack))];

  return (
    <section className="chip-result" aria-labelledby="chip-total">
      <p className="chip-total" id="chip-total">
        <span>סך הכול</span>
        <strong>{formatPoints(total)}</strong>
        <span>נקודות</span>
      </p>
      <table className="chip-table">
        <thead>
          <tr>
            <th scope="col">צבע</th>
            <th scope="col">כמות</th>
            <th scope="col">שווי</th>
          </tr>
        </thead>
        <tbody>
          {values.map(({ color, value }) => {
            const count = counts[color] ?? 0;
            const label = CHIP_COLORS[color].label;
            return (
              <tr key={color}>
                <th scope="row">
                  <Swatch color={color} /> {label} <small>× {formatPoints(value)}</small>
                </th>
                <td>
                  <span className="stepper">
                    <button type="button" aria-label={`פחות צ׳יפ ${label}`} disabled={count === 0} onClick={() => onCount(color, count - 1)}>
                      −
                    </button>
                    <output aria-live="polite" aria-label={`${count} צ׳יפים בצבע ${label}`}>
                      {count}
                    </output>
                    <button type="button" aria-label={`עוד צ׳יפ ${label}`} onClick={() => onCount(color, count + 1)}>
                      +
                    </button>
                  </span>
                </td>
                <td>{formatPoints(count * value)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="chip-hint">טעינו בספירה? מתקנים עם + ו־− והסכום מתעדכן.</p>
      {scan.unlisted.length > 0 && (
        <p className="notice chip-notice">
          בתמונה יש גם צ׳יפים בצבעים שלא הגדרתם: {scan.unlisted.map((item) => `${item.color} (${item.count})`).join(', ')}. הוסיפו להם ערך וסרקו שוב.
        </p>
      )}
      {scan.note && <p className="notice chip-notice">{scan.note}</p>}
      {stacks.length > 0 && (
        <details className="chip-stacks">
          <summary>פירוט לפי ערימות</summary>
          <ul>
            {stacks.map((stack) => (
              <li key={stack}>
                <strong>{stack}:</strong>{' '}
                {scan.stacks
                  .filter((part) => part.stack === stack)
                  .map((part) => `${part.count} ${CHIP_COLORS[part.color].label}`)
                  .join(', ')}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

export function ChipScanner() {
  const app = useApp();
  const [rows, setRows] = useState<Row[]>(loadRows);
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [scan, setScan] = useState<ChipScan | null>(null);
  const [counts, setCounts] = useState<Partial<Record<ChipColor, number>>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const parsed = toValues(rows);
  const values = 'values' in parsed ? parsed.values : [];

  useEffect(() => {
    if ('values' in parsed) saveValues(parsed.values);
  }, [rows]); // parsed is derived from rows

  useEffect(() => () => void (photo && URL.revokeObjectURL(photo.preview)), [photo]);

  const pick = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setError(null);
    setScan(null);
    try {
      setPhoto(await preparePhoto(file));
    } catch {
      setPhoto(null);
      setError('לא הצלחנו לפתוח את התמונה. נסו לצלם שוב או לבחור תמונה אחרת.');
    }
  };

  const count = async () => {
    if ('error' in parsed) {
      setError(parsed.error);
      return;
    }
    if (!photo) {
      setError('קודם מצלמים או בוחרים תמונה של הצ׳יפים.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { scan: result } = await api<{ scan: ChipScan }>('POST', '/chips/scan', { image: photo.data, mediaType: 'image/jpeg', chips: parsed.values });
      setScan(result);
      setCounts(result.counts);
    } catch (problem) {
      setError(errorText(problem));
    } finally {
      setBusy(false);
    }
  };

  const signedOut = app.ready && (!app.storage || !app.me);

  return (
    <main className="screen screen-chips with-nav">
      <h1>סורק צ׳יפים</h1>
      <p className="context">מצלמים את ערימות הצ׳יפים מהצד, ואנחנו סופרים כמה נקודות יש לכם.</p>

      {signedOut &&
        (app.storage ? (
          <div className="notice chip-notice">
            <p>הסריקה זמינה למשתמשים מחוברים.</p>
            <button type="button" className="text-link" onClick={() => navigate('profile')}>
              התחברות או הרשמה
            </button>
          </div>
        ) : (
          <p className="notice chip-notice">הסריקה עדיין לא זמינה, כי מסד הנתונים של האתר לא מחובר.</p>
        ))}

      <div className="form">
        <ValueRows
          rows={rows}
          onChange={(next) => {
            setRows(next);
            setError(null);
          }}
        />

        <label className="photo-pick">
          <input type="file" accept="image/*" className="visually-hidden" onChange={(event) => void pick(event)} />
          {photo ? <img src={photo.preview} alt="התמונה שתיספר" /> : <span>📷 צילום או בחירת תמונה</span>}
        </label>
        {photo && <p className="chip-hint">נגיעה בתמונה מחליפה אותה.</p>}

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <PrimaryButton onClick={() => void count()} busy={busy}>
          {busy ? 'סופרים…' : 'ספירת הנקודות'}
        </PrimaryButton>
        {busy && (
          <p className="chip-hint" role="status">
            הספירה לוקחת בדרך כלל עד חצי דקה.
          </p>
        )}
      </div>

      {scan && <Result scan={scan} values={values} counts={counts} onCount={(color, n) => setCounts({ ...counts, [color]: Math.max(0, n) })} />}
      <BottomNav />
    </main>
  );
}
