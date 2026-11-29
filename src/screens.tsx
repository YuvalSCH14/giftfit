import { useCallback, useEffect, useId, useState, type FormEvent } from 'react';
import type { Review } from './api-types';
import {
  OCCASIONS,
  REGIONS,
  RELAXED_LABELS,
  searchCatalog,
  searchTitle,
  storesFor,
  type Gift,
  type Occasion,
  type Recommendation,
  type Relaxed,
  type Search,
} from './catalog';
import { BackButton, GiftCard, GiftMedia, HeartButton, Price, PrimaryButton, RatingBadge, SearchBar, Stars, art, illustration, occasionArt } from './components';
import { varied } from './questionnaire';
import { api, errorText, useApp } from './state';
import { EMPTY_FORM, href, navigate } from './storage';

// The six occasions of the home frame, in its left-to-right, top-to-bottom order.
const HOME_OCCASIONS: Occasion[] = ['birthday', 'anniversary', 'wedding', 'barMitzvah', 'brit', 'holiday'];
const INITIAL_RESULTS = 4;
const HOME_TILES = 6;

const formatDate = (iso: string) => new Date(iso).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric', year: 'numeric' });

function Card(props: { gift: Gift; variant: 'tile' | 'compact' | 'large' }) {
  const { favorites, ratings } = useApp();
  return <GiftCard {...props} saved={favorites.has(props.gift.id)} onToggle={favorites.toggle} rating={ratings[props.gift.id]} />;
}

export function Home(props: { query: string; onQuery: (query: string) => void }) {
  const { catalog, popular, getGift, search } = useApp();
  // Most-saved gifts first, then the rest of the catalog.
  const saved = popular.map(getGift).filter((gift): gift is Gift => Boolean(gift));
  const tiles = [...saved, ...varied(catalog, HOME_TILES, new Set(saved.map((gift) => gift.id)))].slice(0, HOME_TILES);

  return (
    <main className="screen screen-home">
      <SearchBar value={props.query} onChange={props.onQuery} onSubmit={() => navigate('find')} />
      <h1 className="home-title">מחפשים מתנה ?</h1>
      <PrimaryButton onClick={() => navigate('search')}>תעזרו לי למצא מתנה</PrimaryButton>

      <section aria-labelledby="occasions-title">
        <h2 id="occasions-title">מתנות לפי אירועים</h2>
        {/* Positions are fixed in the design, so the grid is LTR. */}
        <ul className="occasions" dir="ltr">
          {HOME_OCCASIONS.map((occasion) => (
            <li key={occasion}>
              <button
                type="button"
                className="tile"
                onClick={() => {
                  // A shortcut starts a fresh search with the occasion already answered.
                  search.setForm({ ...EMPTY_FORM, occasion });
                  navigate('search');
                }}
              >
                <img src={occasionArt(occasion)} alt="" width={70} height={56} />
                <span dir="rtl">{OCCASIONS[occasion]}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="best-title">
        <h2 id="best-title">המתנות הנמכרות ביותר</h2>
        <ul className="tile-row">
          {tiles.map((gift) => (
            <li key={gift.id}>
              <Card variant="tile" gift={gift} />
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}

const WELCOME = [
  { title: 'ברוכים הבאים לאפליקציית GIFTFIT', action: 'הבא' },
  { title: 'עונים על כמה שאלות קצרות ומקבלים רעיונות למתנה המושלמת', action: 'הבא' },
  { title: 'מצאתם מתנה שאהבתם? גלו איפה אפשר לקנות אותה', action: 'בואו נתחיל' },
];

/** The three welcome screens shown on a first visit. */
export function Welcome({ onDone }: { onDone: () => void }) {
  const { setFlowActive } = useApp();
  const [step, setStep] = useState(0);
  const screen = WELCOME[step];

  // The bottom bar waits until the welcome is over.
  useEffect(() => {
    setFlowActive(true);
    return () => setFlowActive(false);
  }, [setFlowActive]);

  return (
    <main className="screen screen-welcome">
      <h1 key={step}>{screen.title}</h1>
      <div className="welcome-art" aria-hidden="true">
        {step === 0 && <img src={art('onboarding-1.png')} alt="" width={359} height={359} />}
        {step === 1 && (
          <div className="welcome-collage">
            {(['birthday', 'anniversary', 'wedding', 'barMitzvah', 'brit', 'holiday'] as Occasion[]).map((occasion) => (
              <span key={occasion}>
                <img src={occasionArt(occasion)} alt="" />
              </span>
            ))}
          </div>
        )}
        {step === 2 && (
          <div className="welcome-collage">
            {['care', 'book', 'flowers', 'headphones', 'chocolate', 'backpack'].map((name) => (
              <span key={name}>
                <img src={illustration(name)} alt="" />
              </span>
            ))}
          </div>
        )}
      </div>
      <div className="welcome-dots" aria-hidden="true">
        {WELCOME.map((item, index) => (
          <span key={item.title} className={index === step ? 'current' : undefined} />
        ))}
      </div>
      <PrimaryButton onClick={() => (step < WELCOME.length - 1 ? setStep(step + 1) : onDone())}>{screen.action}</PrimaryButton>
    </main>
  );
}

export function Results(props: {
  search: Search;
  results: Recommendation[];
  /** Set when nothing matched every choice and these are the closest gifts instead. */
  relaxed: Relaxed[];
  expanded: boolean;
  onExpand: () => void;
}) {
  const { results, relaxed } = props;
  if (results.length === 0) {
    return (
      <main className="screen screen-results">
        <h1>לא מצאנו מתנות מתאימות</h1>
        <p className="empty">אין בקטלוג מתנה בטווח התקציב הזה. נסו לבחור טווח תקציב אחר.</p>
        <PrimaryButton onClick={() => navigate('search')}>עריכת החיפוש</PrimaryButton>
      </main>
    );
  }

  const visible = props.expanded ? results : results.slice(0, INITIAL_RESULTS);
  return (
    <main className="screen screen-results">
      <h1>{relaxed.length ? 'לא מצאנו התאמה מלאה' : searchTitle(props.search)}</h1>
      {relaxed.length > 0 && (
        <p className="notice" role="status">
          אלה המתנות הקרובות ביותר, בלי להתחשב ב{relaxed.map((key) => RELAXED_LABELS[key]).join(' וב')}. התקציב נשמר.
        </p>
      )}
      <a className="text-link" href={href('search')}>
        עריכת החיפוש
      </a>
      <ul className="result-list">
        {visible.map(({ gift }) => (
          <li key={gift.id}>
            <Card variant="large" gift={gift} />
          </li>
        ))}
      </ul>
      {visible.length < results.length ? (
        <PrimaryButton onClick={props.onExpand}>להמלצות נוספות</PrimaryButton>
      ) : (
        <p className="end-note" role="status">
          {results.length === 1 ? 'זו ההמלצה היחידה לחיפוש הזה.' : `אלה כל ${results.length} ההמלצות לחיפוש הזה.`}
        </p>
      )}
    </main>
  );
}

function StarPicker({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  const name = useId();
  return (
    <fieldset className="star-picker">
      <legend>הדירוג שלך</legend>
      {[1, 2, 3, 4, 5].map((n) => (
        <label key={n}>
          <input type="radio" name={name} checked={value === n} onChange={() => onChange(n)} />
          <img className={n <= value ? undefined : 'star-off'} src={art('star.svg')} alt="" width={30} height={29} />
          <span className="visually-hidden">{n === 1 ? 'כוכב אחד' : `${n} כוכבים`}</span>
        </label>
      ))}
    </fieldset>
  );
}

function Reviews({ gift }: { gift: Gift }) {
  const { storage, me, ratings, setRatings, toast } = useApp();
  const [reviews, setReviews] = useState<Review[] | null>(null);
  const [rating, setRating] = useState(0);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const summary = ratings[gift.id];

  const load = useCallback(async () => {
    try {
      const data = await api<{ reviews: Review[] }>('GET', `/reviews?gift=${gift.id}`);
      setReviews(data.reviews);
      const mine = data.reviews.find((review) => review.mine);
      if (mine) {
        setRating(mine.rating);
        setText(mine.text);
      }
    } catch {
      setReviews([]);
    }
  }, [gift.id]);

  useEffect(() => {
    if (storage) void load();
    else setReviews([]);
  }, [storage, load, me?.email]);

  const run = async (path: string, body: object, done: string) => {
    setBusy(true);
    setError(null);
    try {
      const data = await api<{ ratings: typeof ratings }>('POST', path, body);
      setRatings(data.ratings);
      await load();
      toast(done);
    } catch (problem) {
      setError(errorText(problem));
    } finally {
      setBusy(false);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (rating === 0) {
      setError('בחרו דירוג בכוכבים לפני הפרסום.');
      return;
    }
    void run('/reviews', { giftId: gift.id, rating, text }, 'הביקורת פורסמה');
  };

  const mine = reviews?.find((review) => review.mine);
  return (
    <section className="reviews" aria-labelledby="reviews-title">
      <h2 id="reviews-title">ביקורות על המוצר</h2>
      {summary && (
        <p className="reviews-summary">
          <RatingBadge rating={summary} /> מתוך 5 · {summary.count === 1 ? 'ביקורת אחת' : `${summary.count} ביקורות`}
        </p>
      )}
      {reviews === null && <p className="reviews-empty">טוענים ביקורות…</p>}
      {reviews?.length === 0 && <p className="reviews-empty">עדיין אין ביקורות על המוצר הזה.</p>}
      {reviews?.map((review) => (
        <div key={review.createdAt + review.name} className="review">
          <p className="review-head">
            <span>{review.name}</span>
            <Stars count={review.rating} />
          </p>
          {review.text && <p>{review.text}</p>}
          <p className="review-meta">
            {formatDate(review.createdAt)}
            {review.author && !review.mine && (
              <button type="button" className="text-link" disabled={busy} onClick={() => run('/reviews/delete', { giftId: gift.id, author: review.author }, 'הביקורת הוסרה')}>
                הסרה
              </button>
            )}
          </p>
        </div>
      ))}

      {storage && me && (
        <form className="review-form" onSubmit={submit}>
          <h3>{mine ? 'הביקורת שלך' : 'כתיבת ביקורת'}</h3>
          <StarPicker value={rating} onChange={setRating} />
          <label className="field" htmlFor="review-text">
            <span>מה דעתך על המוצר? (לא חובה)</span>
            <textarea id="review-text" rows={3} maxLength={500} value={text} onChange={(event) => setText(event.target.value)} />
          </label>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <PrimaryButton type="submit" busy={busy}>
            {mine ? 'עדכון הביקורת' : 'פרסום הביקורת'}
          </PrimaryButton>
          {mine && (
            <button
              type="button"
              className="text-link"
              disabled={busy}
              onClick={() => {
                setRating(0);
                setText('');
                void run('/reviews/delete', { giftId: gift.id }, 'הביקורת נמחקה');
              }}
            >
              מחיקת הביקורת שלי
            </button>
          )}
        </form>
      )}
      {storage && !me && (
        <p className="reviews-cta">
          <a className="text-link" href={href('profile')}>
            התחברו כדי לכתוב ביקורת
          </a>
        </p>
      )}
    </section>
  );
}

export function Details(props: { gift: Gift; search: Search | null; reasons: string[] }) {
  const { favorites, ratings, toast } = useApp();
  const { gift } = props;

  const share = async () => {
    const data = { title: gift.name, text: `${gift.name}, ${gift.price} ש״ח. מצאתי ב־GiftFit`, url: window.location.href };
    try {
      if (navigator.share) {
        await navigator.share(data);
        return;
      }
      await navigator.clipboard.writeText(`${data.text}\n${data.url}`);
      toast('הקישור הועתק');
    } catch (problem) {
      // Closing the share sheet is not an error worth reporting.
      if ((problem as Error).name !== 'AbortError') toast('לא הצלחנו לשתף. אפשר להעתיק את הכתובת מהדפדפן.');
    }
  };

  return (
    <main className="screen screen-details">
      <BackButton />
      <h1>{props.search ? searchTitle(props.search) : 'פרטי המתנה'}</h1>
      <article className="gift-card gift-card-detail">
        <GiftMedia gift={gift} />
        <HeartButton gift={gift} saved={favorites.has(gift.id)} onToggle={favorites.toggle} size="large" />
        {ratings[gift.id] && (
          <span className="card-rating">
            <RatingBadge rating={ratings[gift.id]} />
          </span>
        )}
      </article>

      <section className="gift-info" aria-labelledby="gift-name">
        <h2 id="gift-name">{gift.name}</h2>
        <p className="gift-price">
          <Price value={gift.price} />
        </p>
        {gift.description && <p>{gift.description}</p>}
        {props.reasons.length > 0 && (
          <>
            <h3>למה זה מתאים?</h3>
            <ul>
              {props.reasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          </>
        )}
        {gift.priceCheckedAt && <p className="sample-tag">המחיר נבדק בחנות ב־{formatDate(gift.priceCheckedAt)} ועשוי להשתנות.</p>}
      </section>

      <Reviews gift={gift} />

      {/* Figma order: the purchase action closes the page, under the reviews. */}
      <PrimaryButton onClick={() => navigate('stores', gift.id)}>איפה ניתן לרכוש?</PrimaryButton>
      <PrimaryButton quiet onClick={share}>
        שיתוף המתנה
      </PrimaryButton>
    </main>
  );
}

export function Stores({ gift, search }: { gift: Gift; search: Search | null }) {
  const stores = storesFor(gift, search);
  const count = stores.length === 1 ? 'נמצאה חנות אחת' : `נמצאו ${stores.length} חנויות`;
  return (
    <main className="screen screen-stores">
      <BackButton />
      <h1>{stores.length === 0 ? 'לא נמצאו חנויות' : count}</h1>
      <p className="context">
        עבור <a href={href('gift', gift.id)}>{gift.name}</a>, <Price value={gift.price} />
      </p>
      <ul className="store-list">
        {stores.map((store) => (
          <li key={store.name} className="store">
            <h2>{store.name}</h2>
            <p>
              {[store.delivery ? 'משלוח עד הבית' : '', store.regions.length ? `סניפים ב${store.regions.map((r) => REGIONS[r]).join(', ')}` : '']
                .filter(Boolean)
                .join(' · ')}
            </p>
            {store.url ? (
              <a className="store-link" href={store.url} target="_blank" rel="noopener noreferrer">
                מעבר לעמוד המוצר בחנות
              </a>
            ) : (
              <p className="sample-tag">מוצר לדוגמה, אין עדיין קישור לרכישה</p>
            )}
          </li>
        ))}
      </ul>
      {stores.some((store) => store.regions.length > 0) && <p className="sample-tag">לפני שמגיעים לסניף כדאי לוודא שהמוצר במלאי.</p>}
      {gift.priceCheckedAt && <p className="sample-tag">המחיר נבדק ב־{formatDate(gift.priceCheckedAt)} ועשוי להשתנות.</p>}
    </main>
  );
}

export function FavoritesScreen() {
  const { favorites, getGift, me, storage } = useApp();
  const saved = favorites.ids.map(getGift).filter((gift): gift is Gift => Boolean(gift));
  return (
    <main className="screen screen-favorites">
      <h1>המתנות שאהבתי</h1>
      {saved.length === 0 ? (
        <>
          <p className="empty">כאן יופיעו המתנות שסימנת בלב</p>
          <PrimaryButton onClick={() => navigate('search')}>למצוא מתנה</PrimaryButton>
        </>
      ) : (
        <ul className="grid">
          {saved.map((gift) => (
            <li key={gift.id}>
              <Card variant="compact" gift={gift} />
            </li>
          ))}
        </ul>
      )}
      {storage && !me && saved.length > 0 && (
        <p className="notice">
          המועדפים שמורים רק במכשיר הזה. <a href={href('profile')}>התחברו</a> כדי לראות אותם בכל מכשיר.
        </p>
      )}
    </main>
  );
}

export function Find(props: { query: string; onQuery: (query: string) => void }) {
  const { catalog } = useApp();
  const results = searchCatalog(props.query, catalog);
  const searched = props.query.trim().length > 0;
  return (
    <main className="screen screen-find">
      <h1>חיפוש מתנה</h1>
      <SearchBar value={props.query} onChange={props.onQuery} onSubmit={() => undefined} autoFocus />
      <p className="end-note" role="status">
        {!searched ? 'כתבו שם של מתנה, נושא או חנות.' : results.length === 0 ? '' : results.length === 1 ? 'נמצאה מתנה אחת' : `נמצאו ${results.length} מתנות`}
      </p>
      {searched && results.length === 0 && (
        <>
          <p className="empty">לא מצאנו מתנה שמתאימה ל״{props.query.trim()}״. אפשר לנסות מילה אחרת או להיעזר בשאלון.</p>
          <PrimaryButton onClick={() => navigate('search')}>לשאלון ההתאמה</PrimaryButton>
        </>
      )}
      {results.length > 0 && (
        <ul className="grid">
          {results.map((gift) => (
            <li key={gift.id}>
              <Card variant="compact" gift={gift} />
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}

export function NotFound() {
  return (
    <main className="screen">
      <h1>העמוד לא נמצא</h1>
      <p className="empty">ייתכן שהקישור ישן או שהמתנה הוסרה מהקטלוג.</p>
      <PrimaryButton onClick={() => navigate()}>חזרה לדף הבית</PrimaryButton>
    </main>
  );
}
