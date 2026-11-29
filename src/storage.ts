import { useCallback, useEffect, useState } from 'react';
import { BUDGETS, type AgeGroup, type BudgetId, type Interest, type Occasion, type Recipient, type Region, type Relation, type Search } from './catalog';

const FAVORITES_KEY = 'giftfit:favorites';
const FORM_KEY = 'giftfit:search-form';
const ONBOARDED_KEY = 'giftfit:onboarded';

export type Purchase = 'online' | 'nearby' | 'any';

/** The questionnaire answers as chosen on screen. */
export interface SearchForm {
  recipient: Recipient | null;
  relation: Relation | null;
  occasion: Occasion | null;
  age: AgeGroup | null;
  interests: Interest[];
  budget: BudgetId | null;
  /** אונליין, בקרבתי or לא משנה לי. */
  purchase: Purchase | null;
  /** Asked only for "בקרבתי". */
  region: Region | null;
}

export const EMPTY_FORM: SearchForm = {
  recipient: null,
  relation: null,
  occasion: null,
  age: null,
  interests: [],
  budget: null,
  purchase: null,
  region: null,
};

export function toSearch(form: SearchForm): Search {
  const budget = form.budget ? BUDGETS[form.budget] : null;
  return {
    recipient: form.recipient,
    relation: form.relation,
    occasion: form.occasion,
    age: form.age,
    interests: form.interests,
    budgetMin: budget?.min ?? null,
    budgetMax: budget?.max ?? null,
    fulfilment: form.purchase === 'online' ? 'delivery' : form.purchase === 'nearby' ? 'pickup' : null,
    region: form.purchase === 'nearby' ? form.region : null,
  };
}

type StorageName = 'localStorage' | 'sessionStorage';

function read<T>(storage: StorageName, key: string, fallback: T): T {
  try {
    const raw = window[storage].getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(storage: StorageName, key: string, value: unknown) {
  try {
    window[storage].setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be unavailable (private mode); the app still works for the session.
  }
}

const local = (): StorageName => 'localStorage';
const session = (): StorageName => 'sessionStorage';

/** Favorite gift ids, shared by every screen and kept in localStorage. */
export function useFavorites() {
  const [ids, setIds] = useState<string[]>(() => {
    const stored = read<unknown>(local(), FAVORITES_KEY, []);
    return Array.isArray(stored) ? stored.filter((id): id is string => typeof id === 'string') : [];
  });

  useEffect(() => write(local(), FAVORITES_KEY, ids), [ids]);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === FAVORITES_KEY) setIds(read<string[]>(local(), FAVORITES_KEY, []));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const toggle = useCallback((id: string) => {
    setIds((current) => (current.includes(id) ? current.filter((x) => x !== id) : [...current, id]));
  }, []);

  const has = useCallback((id: string) => ids.includes(id), [ids]);
  /** Replaces the list, for example with the favorites of the account that just signed in. */
  const replace = useCallback((next: string[]) => setIds(next), []);

  return { ids, toggle, has, replace };
}

interface StoredForm {
  form: SearchForm;
  submitted: boolean;
}

/** The questionnaire values, kept for the tab so editing a search and refreshing both restore them. */
export function useSearchForm() {
  const [state, setState] = useState<StoredForm>(() => {
    const stored = read<Partial<StoredForm>>(session(), FORM_KEY, {});
    // Answers saved by an older version of the questionnaire are dropped.
    const saved = stored.form && 'purchase' in stored.form ? stored.form : null;
    return { form: { ...EMPTY_FORM, ...saved }, submitted: saved !== null && stored.submitted === true };
  });

  useEffect(() => write(session(), FORM_KEY, state), [state]);

  const setForm = useCallback((form: SearchForm) => setState((s) => ({ ...s, form })), []);
  const submit = useCallback((form: SearchForm) => setState({ form, submitted: true }), []);
  const reset = useCallback(() => setState({ form: EMPTY_FORM, submitted: false }), []);
  return { form: state.form, submitted: state.submitted, setForm, submit, reset };
}

export type Page = 'welcome' | 'search' | 'results' | 'gift' | 'stores' | 'favorites' | 'find' | 'profile' | 'reminders' | 'admin';

/** Link target for a screen: "#gift-care-kit", "#search", or "#" for home. */
export function href(page?: Page, id?: string): string {
  if (!page) return '#';
  return id ? `#${page}-${id}` : `#${page}`;
}

function parseHash(): string[] {
  // Plain names only ("#gift-care-kit"), so links also survive hosts that drop "#/path" hashes.
  const hash = decodeURIComponent(window.location.hash.replace(/^#\/?/, ''));
  if (!hash) return [];
  const split = hash.search(/[-/]/);
  return split === -1 ? [hash] : [hash.slice(0, split), hash.slice(split + 1)];
}

/** Minimal hash router: "#gift-care-kit" becomes ["gift", "care-kit"]. */
export function useRoute(): string[] {
  const [route, setRoute] = useState<string[]>(parseHash);
  useEffect(() => {
    const onChange = () => {
      setRoute(parseHash());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}

export function navigate(page?: Page, id?: string) {
  window.location.hash = href(page, id).slice(1);
}

export function goBack() {
  if (window.history.length > 1) window.history.back();
  else navigate();
}

/** Whether this device has already seen the welcome screens. */
export function useOnboarded(): [boolean, () => void] {
  const [done, setDone] = useState(() => read<boolean>(local(), ONBOARDED_KEY, false) === true);
  const finish = useCallback(() => {
    write(local(), ONBOARDED_KEY, true);
    setDone(true);
  }, []);
  return [done, finish];
}
