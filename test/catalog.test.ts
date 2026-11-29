import { describe, expect, it } from 'vitest';
import {
  BUDGETS,
  EMPTY_SEARCH,
  MAX_RECOMMENDATIONS,
  OCCASIONS,
  closestMatches,
  complementary as complementaryIn,
  parseGift,
  recommend as recommendIn,
  searchCatalog,
  searchTitle,
  storesFor,
  validateSearch,
  type Gift,
  type Occasion,
  type Search,
} from '../src/catalog';
import { SEED_CATALOG } from '../src/seed';
import { EMPTY_FORM, toSearch } from '../src/storage';
import { DEMO_CATALOG as CATALOG } from './fixtures/demo-catalog';

const recommend = (search: Search) => recommendIn(search, CATALOG);
const complementary = (gift: Gift) => complementaryIn(gift, CATALOG);
const getGift = (id: string) => CATALOG.find((gift) => gift.id === id);

const friendCare: Search = {
  ...EMPTY_SEARCH,
  recipient: 'woman',
  occasion: 'birthday',
  relation: 'friend',
  interests: ['care'],
  budgetMin: 200,
  budgetMax: 300,
  fulfilment: 'pickup',
  region: 'telAviv',
};

const ids = (search: Search) => recommend(search).map((r) => r.gift.id);

describe('catalog', () => {
  it('fixture gifts are valid and have no store links', () => {
    expect(CATALOG).toHaveLength(12);
    expect(new Set(CATALOG.map((g) => g.id)).size).toBe(12);
    expect(CATALOG.flatMap((g) => g.stores).every((s) => s.url === undefined)).toBe(true);
    for (const gift of CATALOG) expect(parseGift(gift)).toEqual({ gift });
  });

  it('every built-in gift is valid, with a real https store link', () => {
    expect(SEED_CATALOG.length).toBeGreaterThanOrEqual(30);
    expect(new Set(SEED_CATALOG.map((g) => g.id)).size).toBe(SEED_CATALOG.length);
    for (const gift of SEED_CATALOG) {
      expect(parseGift(gift)).toEqual({ gift });
      expect(gift.stores[0].url).toMatch(/^https:\/\//);
    }
  });

  it('has gifts for every occasion in the questionnaire, in both catalogs', () => {
    for (const occasion of Object.keys(OCCASIONS) as Occasion[]) {
      expect(recommendIn({ ...EMPTY_SEARCH, occasion }, SEED_CATALOG).length, occasion).toBeGreaterThan(0);
    }
    for (const occasion of ['birthday', 'anniversary', 'barMitzvah', 'brit', 'wedding', 'holiday', 'army', 'promotion'] as Occasion[]) {
      expect(ids({ ...EMPTY_SEARCH, occasion }).length, occasion).toBeGreaterThan(0);
    }
  });
});

describe('recommend', () => {
  it('finds the 249 care kit for a woman friend, care, birthday, 200–300, pickup in Tel Aviv', () => {
    const results = recommend(friendCare);
    const careKit = results.find((r) => r.gift.id === 'care-kit');
    expect(careKit?.gift.price).toBe(249);
    const reasons = careKit!.reasons.join(' | ');
    for (const word of ['טיפוח', 'יום הולדת', 'חבר/ה', 'אשה', 'תל אביב', '249']) expect(reasons).toContain(word);
  });

  it('only gives reasons for choices that matched', () => {
    const [first] = recommend({ ...EMPTY_SEARCH, interests: ['care'] });
    expect(first.reasons).toHaveLength(1);
    expect(first.reasons[0]).toContain('טיפוח');
  });

  it('excludes the 149 bottle and allows a matching gift at exactly 300', () => {
    const found = ids(friendCare);
    expect(found).not.toContain('thermal-bottle');
    expect(found).toContain('candle-set');
    expect(getGift('candle-set')?.price).toBe(300);
  });

  it('treats budget bounds as inclusive', () => {
    expect(ids({ ...EMPTY_SEARCH, budgetMin: 249, budgetMax: 249 })).toEqual(['care-kit']);
  });

  it('never suggests a gift made for someone else, or for another age', () => {
    expect(ids({ ...EMPTY_SEARCH, recipient: 'boy', interests: ['care'] })).toEqual([]);
    expect(ids({ ...EMPTY_SEARCH, recipient: 'man', interests: ['care'] })).toEqual([]);
    expect(ids({ ...EMPTY_SEARCH, recipient: 'other', interests: ['care'] })).toContain('care-kit');
    expect(ids({ ...EMPTY_SEARCH, age: 'kids' })).toEqual(['board-game']);
    for (const { gift } of recommend({ ...EMPTY_SEARCH, age: 'baby' })) expect(gift.ages).toContain('baby');
  });

  it('filters pickup searches by region', () => {
    const haifa = recommend({ ...EMPTY_SEARCH, fulfilment: 'pickup', region: 'haifa' });
    expect(haifa.length).toBeGreaterThan(0);
    for (const { gift } of haifa) expect(gift.stores.some((s) => s.regions.includes('haifa'))).toBe(true);
    expect(ids({ ...friendCare, region: 'beerSheva' })).not.toContain('care-kit');
  });

  it('keeps pickup-only gifts out of online searches', () => {
    expect(ids({ ...EMPTY_SEARCH, fulfilment: 'delivery', interests: ['design'] })).not.toContain('plant');
  });

  it('supports several interests and ranks gifts matching more of them first', () => {
    const results = recommend({ ...EMPTY_SEARCH, interests: ['care', 'design'] });
    expect(results[0].gift.id).toBe('candle-set');
    expect(results.map((r) => r.gift.id)).toContain('care-kit');
  });

  it('returns at most five recommendations, and none for an impossible search', () => {
    expect(recommend(EMPTY_SEARCH)).toHaveLength(MAX_RECOMMENDATIONS);
    expect(recommend({ ...friendCare, budgetMin: 5000, budgetMax: 6000 })).toEqual([]);
  });
});

describe('questionnaire answers', () => {
  it('turns a budget range and a purchase choice into search limits', () => {
    expect(toSearch({ ...EMPTY_FORM, budget: 'b200' })).toMatchObject({ budgetMin: 200, budgetMax: 250 });
    expect(toSearch({ ...EMPTY_FORM, budget: 'u100' })).toMatchObject({ budgetMin: null, budgetMax: 100 });
    expect(toSearch({ ...EMPTY_FORM, budget: 'o500' })).toMatchObject({ budgetMin: 500, budgetMax: null });
    expect(toSearch({ ...EMPTY_FORM, purchase: 'online', region: 'haifa' })).toMatchObject({ fulfilment: 'delivery', region: null });
    expect(toSearch({ ...EMPTY_FORM, purchase: 'nearby', region: 'haifa' })).toMatchObject({ fulfilment: 'pickup', region: 'haifa' });
    expect(toSearch({ ...EMPTY_FORM, purchase: 'any', region: 'haifa' })).toMatchObject({ fulfilment: null, region: null });
    expect(toSearch(EMPTY_FORM)).toEqual(EMPTY_SEARCH);
  });

  it('offers eight budget ranges that cover every price without gaps', () => {
    const ranges = Object.values(BUDGETS);
    expect(ranges).toHaveLength(8);
    for (let i = 1; i < ranges.length; i++) expect(ranges[i].min).toBe(ranges[i - 1].max);
  });
});

describe('validateSearch', () => {
  it('rejects a reversed budget and accepts open-ended ones', () => {
    expect(validateSearch({ ...EMPTY_SEARCH, budgetMin: 300, budgetMax: 200 })).toMatch(/מינימום/);
    expect(recommend({ ...EMPTY_SEARCH, budgetMin: 300, budgetMax: 200 })).toEqual([]);
    expect(validateSearch({ ...EMPTY_SEARCH, budgetMin: 200 })).toBeNull();
  });
});

describe('helpers', () => {
  it('builds the results heading from the chosen occasion and relation', () => {
    expect(searchTitle(friendCare)).toBe('מתנות מתאימות ליום הולדת של חבר/ה');
    expect(searchTitle({ ...EMPTY_SEARCH, relation: 'family' })).toBe('מתנות מתאימות לבן/בת משפחה');
    expect(searchTitle({ ...EMPTY_SEARCH, occasion: 'army', relation: 'other' })).toBe('מתנות מתאימות לגיוס לצבא');
    expect(searchTitle(EMPTY_SEARCH)).toBe('מתנות מתאימות');
  });

  it('lists only the stores that fit a pickup search', () => {
    const stores = storesFor(getGift('care-kit')!, friendCare);
    expect(stores).toHaveLength(1);
    expect(stores[0].regions).toEqual(['telAviv']);
    expect(storesFor(getGift('care-kit')!, null)).toHaveLength(3);
  });

  it('suggests complementary gifts that share an interest', () => {
    expect(complementary(getGift('care-kit')!).map((g) => g.id)).toEqual(['candle-set']);
    expect(complementary(getGift('candle-set')!).length).toBe(2);
  });
});

describe('closestMatches', () => {
  it('drops the interests first and says so, never the budget', () => {
    const search: Search = { ...friendCare, interests: ['tech'] };
    expect(recommend(search)).toEqual([]);
    const { results, relaxed } = closestMatches(search, CATALOG);
    expect(relaxed).toEqual(['interests']);
    expect(results.map((r) => r.gift.id)).toContain('care-kit');
    for (const { gift } of results) expect(gift.price).toBeGreaterThanOrEqual(200);
  });

  it('returns nothing when even the budget alone cannot be met', () => {
    expect(closestMatches({ ...friendCare, budgetMin: 5000, budgetMax: 6000 }, CATALOG).results).toEqual([]);
  });
});

describe('searchCatalog', () => {
  it('finds gifts by name, tag and with a Hebrew prefix letter', () => {
    expect(searchCatalog('בקבוק', CATALOG).map((g) => g.id)).toEqual(['thermal-bottle']);
    expect(searchCatalog('טיפוח', CATALOG).map((g) => g.id)).toEqual(['care-kit', 'candle-set']);
    expect(searchCatalog('לתינוק', CATALOG).map((g) => g.id)).toContain('baby-blanket');
    expect(searchCatalog('ספר בישול', CATALOG)[0].id).toBe('cookbook');
    expect(searchCatalog('   ', CATALOG)).toEqual([]);
    expect(searchCatalog('מטוס', CATALOG)).toEqual([]);
  });
});

describe('parseGift', () => {
  const base = getGift('care-kit')!;
  it('rejects unsafe links and missing fields with a Hebrew message', () => {
    expect(parseGift({ ...base, stores: [{ name: 'חנות', url: 'javascript:alert(1)', regions: [], delivery: true }] })).toHaveProperty('error');
    expect(parseGift({ ...base, stores: [{ name: 'חנות', url: 'http://example.com', regions: [], delivery: true }] })).toHaveProperty('error');
    expect(parseGift({ ...base, price: -5 })).toHaveProperty('error');
    expect(parseGift({ ...base, id: 'Bad Id!' })).toHaveProperty('error');
    expect(parseGift({ ...base, occasions: ['housewarming'] })).toHaveProperty('error');
    expect(parseGift({ ...base, stores: [] })).toHaveProperty('error');
  });

  it('keeps a valid https link and drops unknown or non-tag values', () => {
    const parsed = parseGift({ ...base, interests: ['care', 'nonsense'], recipients: ['woman', 'other'], relations: ['friend', 'other'], stores: [{ name: 'חנות', url: 'https://example.com/p/1', regions: ['telAviv', 'mars'], delivery: true }] });
    expect(parsed).toMatchObject({ gift: { interests: ['care'], recipients: ['woman'], relations: ['friend'], stores: [{ url: 'https://example.com/p/1', regions: ['telAviv'], delivery: true }] } });
  });
});
