// The gift questionnaire: seven questions, one per screen, each answered by tapping a tile.
// Texts, order and tile positions follow the questionnaire frames in the Figma file.
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  AGE_GROUPS,
  BUDGETS,
  INTERESTS,
  OCCASIONS,
  RECIPIENTS,
  REGIONS,
  RELATIONS,
  type Gift,
  type Interest,
  type Occasion,
} from './catalog';
import { Choices, PrimaryButton, asset, illustration, occasionArt } from './components';
import './questionnaire.css';
import { useApp } from './state';
import { EMPTY_FORM, navigate, type Purchase, type SearchForm } from './storage';

/** One gift per category, so a short row shows variety. */
export function varied(gifts: Gift[], count: number, skip: Set<string> = new Set()): Gift[] {
  const seen = new Set<string>();
  const out: Gift[] = [];
  for (const gift of gifts) {
    if (skip.has(gift.id) || seen.has(gift.category)) continue;
    seen.add(gift.category);
    out.push(gift);
    if (out.length === count) break;
  }
  return out;
}

const STEPS = ['recipient', 'relation', 'occasion', 'age', 'interests', 'budget', 'purchase'] as const;
type StepKey = (typeof STEPS)[number];
/** Step index of the summary shown when editing a finished search. */
const REVIEW = STEPS.length;

const TEXT: Record<StepKey, { title: string; hint: string }> = {
  recipient: { title: 'למי המתנה?', hint: 'למי מיועדת המתנה?' },
  relation: { title: 'הקרבה בינך לבין מקבל המתנה', hint: 'בחר את הקרבה למקבל המתנה' },
  occasion: { title: 'סוג האירוע', hint: 'מהו האירוע שחוגג מקבל המתנה?' },
  age: { title: 'גיל', hint: 'מה גילו של מקבל המתנה?' },
  interests: { title: 'תחומי עניין', hint: 'בחר את תחומי העניין של מקבל המתנה. אפשר לבחור יותר מאחד' },
  budget: { title: 'תקציב', hint: 'בחר את טווח התקציב שמתאים לך ונציע לך מתנות המתאימות' },
  purchase: { title: 'רכישה', hint: 'בחר את העדפתך כיצד תרצה לרכוש את המתנה' },
};

const PURCHASES: Record<Purchase, string> = { online: 'אונליין', nearby: 'בקרבתי', any: 'לא משנה לי' };
const BUDGET_LABELS = Object.fromEntries(Object.entries(BUDGETS).map(([id, range]) => [id, range.label])) as Record<keyof typeof BUDGETS, string>;

// Stand-in pictures for the interest tiles until the illustrations from the Figma frame are exported.
const INTEREST_ART: Record<Interest, string> = {
  tech: 'gadget',
  sport: 'sport',
  care: 'care',
  music: 'headphones',
  design: 'candle',
  travel: 'backpack',
  books: 'book',
  cooking: 'kitchen',
};

function isAnswered(form: SearchForm, key: StepKey): boolean {
  switch (key) {
    case 'interests':
      return form.interests.length > 0;
    default:
      return form[key] !== null;
  }
}

function summary(form: SearchForm, key: StepKey): string {
  switch (key) {
    case 'recipient':
      return form.recipient ? RECIPIENTS[form.recipient] : '';
    case 'relation':
      return form.relation ? RELATIONS[form.relation] : '';
    case 'occasion':
      return form.occasion ? OCCASIONS[form.occasion] : '';
    case 'age':
      return form.age ? AGE_GROUPS[form.age] : '';
    case 'interests':
      return form.interests.map((i) => INTERESTS[i]).join(', ');
    case 'budget':
      return form.budget ? BUDGETS[form.budget].label : '';
    case 'purchase':
      if (!form.purchase) return '';
      return form.purchase === 'nearby' && form.region ? `${PURCHASES.nearby}, ${REGIONS[form.region]}` : PURCHASES[form.purchase];
  }
}

/**
 * The questionnaire keeps its step in the browser history entry, so the phone's Back
 * gesture walks back through the questions without leaving the screen.
 */
interface WizardEntry {
  gfStep: number;
  /** How many wizard entries were pushed before this one in this visit. */
  gfDepth: number;
  /** Changing one answer from the summary: confirming returns to the summary. */
  gfReturn?: boolean;
}

function readEntry(): WizardEntry | null {
  try {
    const state = window.history.state as Partial<WizardEntry> | null;
    if (state && typeof state.gfStep === 'number' && state.gfStep >= 0 && state.gfStep <= REVIEW) {
      return { gfStep: state.gfStep, gfDepth: state.gfDepth ?? 0, gfReturn: state.gfReturn === true };
    }
  } catch {
    // Some embedded hosts do not expose history state.
  }
  return null;
}

function writeEntry(entry: WizardEntry, mode: 'push' | 'replace') {
  try {
    if (mode === 'push') window.history.pushState(entry, '');
    else window.history.replaceState(entry, '');
  } catch {
    // Without history the in-page Back button still works.
  }
}

const isEmpty = (form: SearchForm) => JSON.stringify(form) === JSON.stringify(EMPTY_FORM);

/** Where to open: the summary when editing a finished search, otherwise the first unanswered question. */
function openingStep(form: SearchForm, submitted: boolean): number {
  if (submitted) return REVIEW;
  if (isEmpty(form)) return 0;
  // A home shortcut answers the occasion only: start from the top and pass over it on the way.
  return STEPS.findIndex((key) => !isAnswered(form, key));
}

/** How long a tapped tile stays visible as selected before the next question appears. */
const ADVANCE_DELAY = 220;

interface TileProps {
  label: string;
  picture?: string;
  selected: boolean;
  multiple?: boolean;
  onPick: () => void;
}

function Tile({ label, picture, selected, multiple, onPick }: TileProps) {
  return (
    <button
      type="button"
      className={`tile q-tile${picture ? '' : ' q-tile-text'}`}
      role={multiple ? 'checkbox' : 'radio'}
      aria-checked={selected}
      onClick={onPick}
    >
      {picture && <img src={picture} alt="" />}
      <span dir="rtl">{label}</span>
    </button>
  );
}

export function Questionnaire() {
  const { search, setFlowActive } = useApp();
  const { form } = search;

  const [opening] = useState(() => {
    const entry = readEntry();
    if (entry) return { step: entry.gfStep, editing: entry.gfReturn === true };
    const step = openingStep(form, search.submitted);
    return { step: step === -1 ? REVIEW : step, editing: false };
  });
  const [step, setStep] = useState(opening.step);
  /** True while changing a single answer from the summary. */
  const [editing, setEditing] = useState(opening.editing);
  // The process has begun once a question was answered or passed, or when opening with answers in place.
  const [started, setStarted] = useState(() => !(opening.step === 0 && isEmpty(form)));
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  const timer = useRef<number | undefined>(undefined);

  // The bottom bar steps aside while the process is under way and always returns on leaving.
  useEffect(() => {
    setFlowActive(started);
    return () => setFlowActive(false);
  }, [started, setFlowActive]);

  const show = useCallback((next: number, edit: boolean) => {
    window.clearTimeout(timer.current);
    moved.current = true;
    setStep(next);
    setEditing(edit);
  }, []);

  useEffect(() => {
    if (!readEntry()) writeEntry({ gfStep: opening.step, gfDepth: 0 }, 'replace');
    const onPop = () => {
      const entry = readEntry();
      if (entry) show(entry.gfStep, entry.gfReturn === true);
    };
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      window.clearTimeout(timer.current);
    };
  }, [opening.step, show]);

  // After moving between steps, start at the top and let a screen reader read the new question.
  useEffect(() => {
    if (!moved.current) return;
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [step]);

  const go = (next: number, edit = false) => {
    writeEntry({ gfStep: next, gfDepth: (readEntry()?.gfDepth ?? 0) + 1, gfReturn: edit }, 'push');
    show(next, edit);
  };

  const finish = (answers: SearchForm) => {
    window.clearTimeout(timer.current);
    search.submit(answers);
    navigate('results');
  };

  /** Moves on from a question: to the next one, to the results after the last, or back to the summary. */
  const advance = (from: number, edit: boolean, answers: SearchForm) => {
    setStarted(true);
    if (edit) {
      const entry = readEntry();
      if (entry?.gfReturn && entry.gfDepth > 0) window.history.back();
      else go(REVIEW);
    } else if (from === STEPS.length - 1) finish(answers);
    else go(from + 1);
  };

  const back = () => {
    if ((readEntry()?.gfDepth ?? 0) > 0) {
      window.history.back();
      return;
    }
    // Opened part-way (pre-filled or editing): step back in place.
    const previous = step === REVIEW ? STEPS.length - 1 : step - 1;
    writeEntry({ gfStep: previous, gfDepth: 0 }, 'replace');
    show(previous, false);
  };

  /** Saves an answer. A single-choice answer shows as selected for a moment, then the next question appears. */
  const answer = (patch: Partial<SearchForm>, thenAdvance: boolean) => {
    const next = { ...form, ...patch };
    search.setForm(next);
    window.clearTimeout(timer.current);
    if (!thenAdvance) return;
    const from = step;
    const edit = editing;
    setStarted(true);
    timer.current = window.setTimeout(() => advance(from, edit, next), ADVANCE_DELAY);
  };

  /** Tapping the selected tile again clears the answer and stays on the question. */
  const pick = <K extends 'recipient' | 'relation' | 'occasion' | 'age' | 'budget'>(field: K, key: NonNullable<SearchForm[K]>) => {
    const cleared = form[field] === key;
    answer({ [field]: cleared ? null : key } as Partial<SearchForm>, !cleared && step !== STEPS.length - 1);
  };

  const isReview = step === REVIEW;
  const key = isReview ? null : STEPS[step];
  const isLast = step === STEPS.length - 1;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (isReview) finish(form);
    else advance(step, editing, form);
  };

  const clear = () => {
    window.clearTimeout(timer.current);
    search.reset();
    setStarted(false);
    writeEntry({ gfStep: 0, gfDepth: readEntry()?.gfDepth ?? 0 }, 'replace');
    show(0, false);
  };

  const tiles = <K extends string>(options: Record<K, string>, selected: K[], onPick: (key: K) => void, picture?: (key: K) => string | undefined, multiple = false) =>
    (Object.entries(options) as [K, string][]).map(([option, label]) => (
      <Tile key={option} label={label} picture={picture?.(option)} selected={selected.includes(option)} multiple={multiple} onPick={() => onPick(option)} />
    ));

  const question = (): ReactNode => {
    switch (key) {
      case 'recipient':
        return (
          <div className="q-grid q-grid-rows q-grid-odd" role="radiogroup" aria-labelledby="q-title" dir="ltr">
            {tiles(RECIPIENTS, form.recipient ? [form.recipient] : [], (k) => pick('recipient', k))}
          </div>
        );
      case 'relation':
        return (
          <div className="q-grid q-grid-rows" role="radiogroup" aria-labelledby="q-title" dir="ltr">
            {tiles(RELATIONS, form.relation ? [form.relation] : [], (k) => pick('relation', k))}
          </div>
        );
      case 'occasion':
        return (
          <div className="q-grid q-grid-rows q-grid-tight" role="radiogroup" aria-labelledby="q-title" dir="ltr">
            {tiles(OCCASIONS, form.occasion ? [form.occasion] : [], (k) => pick('occasion', k), (k: Occasion) => occasionArt(k))}
          </div>
        );
      case 'age':
        return (
          <div className="q-grid q-grid-columns q-grid-tight" role="radiogroup" aria-labelledby="q-title" dir="ltr">
            {tiles(AGE_GROUPS, form.age ? [form.age] : [], (k) => pick('age', k))}
          </div>
        );
      case 'interests':
        return (
          <div className="q-grid q-grid-rows q-grid-tight" role="group" aria-labelledby="q-title" dir="ltr">
            {tiles(
              INTERESTS,
              form.interests,
              (k) => answer({ interests: form.interests.includes(k) ? form.interests.filter((i) => i !== k) : [...form.interests, k] }, false),
              (k: Interest) => illustration(INTEREST_ART[k]),
              true,
            )}
          </div>
        );
      case 'budget':
        return (
          <div className="q-grid q-grid-columns q-grid-tight" role="radiogroup" aria-labelledby="q-title" dir="ltr">
            {tiles(BUDGET_LABELS, form.budget ? [form.budget] : [], (k) => pick('budget', k))}
          </div>
        );
      case 'purchase':
        return (
          <>
            <div className="q-grid q-grid-single" role="radiogroup" aria-labelledby="q-title" dir="ltr">
              {tiles(PURCHASES, form.purchase ? [form.purchase] : [], (k) => answer({ purchase: form.purchase === k ? null : k }, false))}
            </div>
            {form.purchase === 'nearby' && (
              <div className="q-region">
                <Choices legend="באיזה אזור?" showLegend options={REGIONS} selected={form.region ? [form.region] : []} onPick={(k) => answer({ region: form.region === k ? null : k }, false)} />
              </div>
            )}
          </>
        );
      default:
        return null;
    }
  };

  return (
    <main className={`screen screen-search${key ? ` q-${key}` : ''}`}>
      {step > 0 && (
        <p className="q-top">
          <button type="button" className="back" onClick={back}>
            <img src={asset('chevron.svg')} alt="" width={14} height={7} />
            חזרה
          </button>
          {key && (
            <span className="q-count" role="status">
              שאלה {step + 1} מתוך {STEPS.length}
            </span>
          )}
        </p>
      )}
      <form className="q-form" onSubmit={submit} noValidate>
        <h1 id="q-title" ref={heading} tabIndex={-1}>
          {key ? TEXT[key].title : 'הבחירות שלך'}
        </h1>
        <p className="q-hint">{key ? TEXT[key].hint : 'אפשר לשנות כל תשובה לפני החיפוש'}</p>

        {isReview ? (
          <ul className="q-review">
            {STEPS.map((item, index) => (
              <li key={item}>
                <button type="button" className="q-review-row" onClick={() => go(index, true)}>
                  <span className="q-review-label">{TEXT[item].title}</span>
                  <span className={`q-review-value${isAnswered(form, item) ? '' : ' q-review-none'}`}>{summary(form, item) || 'לא נבחר'}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          question()
        )}

        <div className="sticky-cta">
          <PrimaryButton type="submit">{isReview || (isLast && !editing) ? 'למתנות מומלצות' : editing ? 'אישור' : 'המשך'}</PrimaryButton>
        </div>
        {!isEmpty(form) && (
          <button type="button" className="text-link" onClick={clear}>
            ניקוי הבחירות
          </button>
        )}
      </form>
    </main>
  );
}
