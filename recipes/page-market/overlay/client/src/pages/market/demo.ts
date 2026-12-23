// Demo data for the market page. Every listing, shop, price, and rating is invented. Replace this file
// with data from your API when you build the real market. The page imports it synchronously, so the
// static HTML of this public page holds the listings.

export type Stay = { id: string; name: string; detail: string; dates: string; price: number; rating: number; tag?: string; kind: StayKind; saved: boolean };
export type StayKind = 'coast' | 'cabins' | 'towns' | 'lakes' | 'countryside';

export type Pin = { id: string; title: string; by: string; aspect: number; topic: PinTopic; saved: boolean };
export type PinTopic = 'gardens' | 'food' | 'coast' | 'home' | 'making';

export type Product = {
  id: string;
  name: string;
  shop: string;
  rating: number;
  reviews: number;
  price: number;
  /** Price before a sale. */
  was?: number;
  tag?: string;
  freeDelivery: boolean;
  shipsThisWeek: boolean;
  category: ProductCategory;
  saved: boolean;
};
export type ProductCategory = 'home' | 'kitchen' | 'books' | 'music' | 'garden';

export const STAY_KINDS: { value: StayKind | 'all'; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'coast', label: 'Coast' },
  { value: 'cabins', label: 'Cabins' },
  { value: 'towns', label: 'Towns' },
  { value: 'lakes', label: 'Lakes' },
  { value: 'countryside', label: 'Countryside' },
];

export const DEMO_STAYS: Stay[] = [
  { id: 's1', name: 'Cabin in Lindmoor', detail: '12 km to the coast', dates: 'Mar 3 – 8', price: 142, rating: 4.92, tag: 'Guest favorite', kind: 'cabins', saved: false },
  { id: 's2', name: 'Whitewashed loft, Ostra', detail: 'Sea view', dates: 'Mar 10 – 15', price: 188, rating: 4.88, kind: 'coast', saved: false },
  { id: 's3', name: "Lighthouse keeper's rooms", detail: 'On the headland', dates: 'Apr 1 – 6', price: 215, rating: 4.97, tag: 'Rare find', kind: 'coast', saved: true },
  { id: 's4', name: 'Villa in the olive hills', detail: 'Pool and garden', dates: 'Mar 18 – 23', price: 320, rating: 4.85, kind: 'countryside', saved: false },
  { id: 's5', name: 'Townhouse near the market', detail: 'City center', dates: 'Mar 6 – 11', price: 126, rating: 4.79, kind: 'towns', saved: false },
  { id: 's6', name: 'Boathouse on the pier', detail: 'Waterfront', dates: 'Apr 12 – 17', price: 168, rating: 4.9, kind: 'lakes', saved: false },
  { id: 's7', name: 'Shingle beach cottage', detail: '2 min to the shore', dates: 'Mar 22 – 27', price: 134, rating: 4.83, kind: 'coast', saved: false },
  { id: 's8', name: 'Old door studio', detail: 'Historic quarter', dates: 'Mar 2 – 7', price: 98, rating: 4.74, kind: 'towns', saved: false },
];

export const PIN_TOPICS: { value: PinTopic | 'all'; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'gardens', label: 'Gardens' },
  { value: 'food', label: 'Food' },
  { value: 'coast', label: 'Coast' },
  { value: 'home', label: 'Home' },
  { value: 'making', label: 'Making' },
];

export const DEMO_PINS: Pin[] = [
  { id: 'p1', title: 'Spring blossom walk', by: 'Garden club', aspect: 4 / 5, topic: 'gardens', saved: false },
  { id: 'p2', title: 'Harvest supper', by: 'Saturday market', aspect: 3 / 4, topic: 'food', saved: false },
  { id: 'p3', title: 'Lighthouse at dawn', by: 'Coast walks', aspect: 2 / 3, topic: 'coast', saved: false },
  { id: 'p4', title: 'Window box ideas', by: 'June Sato', aspect: 1, topic: 'gardens', saved: false },
  { id: 'p5', title: 'Quiet corner cafe', by: 'Cafe meetups', aspect: 4 / 5, topic: 'food', saved: false },
  { id: 'p6', title: 'Weave your own', by: 'Making club', aspect: 3 / 4, topic: 'making', saved: true },
  { id: 'p7', title: 'Field at sunset', by: 'Run club', aspect: 1, topic: 'coast', saved: false },
  { id: 'p8', title: 'Summer berries', by: 'Mo Bakery', aspect: 4 / 5, topic: 'food', saved: false },
  { id: 'p9', title: 'Pier swim spots', by: 'Coast walks', aspect: 3 / 4, topic: 'coast', saved: false },
  { id: 'p10', title: 'Moss garden', by: 'Garden club', aspect: 2 / 3, topic: 'gardens', saved: false },
  { id: 'p11', title: 'Morning mugs', by: 'Book swap', aspect: 1, topic: 'home', saved: false },
  { id: 'p12', title: 'Hill town weekend', by: 'Rin Lee', aspect: 4 / 5, topic: 'home', saved: false },
];

export const PRODUCT_CATEGORIES: { value: ProductCategory | 'all'; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'home', label: 'Home' },
  { value: 'kitchen', label: 'Kitchen' },
  { value: 'books', label: 'Books' },
  { value: 'music', label: 'Music' },
  { value: 'garden', label: 'Garden' },
];

export const DEMO_PRODUCTS: Product[] = [
  { id: 'r1', name: 'Walnut record player, restored', shop: 'Oak & Needle', rating: 4.9, reviews: 312, price: 240, was: 280, tag: 'Bestseller', freeDelivery: true, shipsThisWeek: true, category: 'music', saved: false },
  { id: 'r2', name: 'Hand-thrown breakfast mug', shop: 'Kiln Lane', rating: 4.8, reviews: 1204, price: 28, freeDelivery: false, shipsThisWeek: true, category: 'kitchen', saved: true },
  { id: 'r3', name: 'Cloth-bound field notebook', shop: 'Paper Harbor', rating: 4.7, reviews: 86, price: 19, freeDelivery: false, shipsThisWeek: true, category: 'books', saved: false },
  { id: 'r4', name: 'Woven wall hanging, cream', shop: 'Loom & Lake', rating: 4.9, reviews: 540, price: 64, tag: 'Handmade', freeDelivery: true, shipsThisWeek: false, category: 'home', saved: false },
  { id: 'r5', name: 'Stoneware tea cup, set of 2', shop: 'Kiln Lane', rating: 4.6, reviews: 221, price: 36, was: 42, freeDelivery: false, shipsThisWeek: true, category: 'kitchen', saved: false },
  { id: 'r6', name: 'Summer berry jam, 3 jars', shop: 'Mo Bakery', rating: 5.0, reviews: 98, price: 18, freeDelivery: false, shipsThisWeek: true, category: 'kitchen', saved: false },
  { id: 'r7', name: 'Oak desk organizer', shop: 'Grain Works', rating: 4.5, reviews: 64, price: 52, freeDelivery: true, shipsThisWeek: false, category: 'home', saved: false },
  { id: 'r8', name: 'Seed starter kit', shop: 'Green Shed', rating: 3.9, reviews: 41, price: 24, freeDelivery: false, shipsThisWeek: true, category: 'garden', saved: false },
];

export type PriceBand = 'any' | 'under-25' | '25-100' | 'over-100';
export const PRICE_BANDS: { value: PriceBand; label: string }[] = [
  { value: 'any', label: 'Any price' },
  { value: 'under-25', label: 'Under $25' },
  { value: '25-100', label: '$25 to $100' },
  { value: 'over-100', label: 'Over $100' },
];

export type SortKey = 'relevance' | 'price-low' | 'price-high' | 'rating';
export const SORTS: { value: SortKey; label: string }[] = [
  { value: 'relevance', label: 'Relevance' },
  { value: 'price-low', label: 'Price: low to high' },
  { value: 'price-high', label: 'Price: high to low' },
  { value: 'rating', label: 'Rating' },
];

export type ShopFilters = {
  query: string;
  category: ProductCategory | 'all';
  price: PriceBand;
  freeDelivery: boolean;
  shipsThisWeek: boolean;
  fourStars: boolean;
};

export const NO_FILTERS: ShopFilters = { query: '', category: 'all', price: 'any', freeDelivery: false, shipsThisWeek: false, fourStars: false };

function inBand(price: number, band: PriceBand) {
  if (band === 'under-25') return price < 25;
  if (band === '25-100') return price >= 25 && price <= 100;
  if (band === 'over-100') return price > 100;
  return true;
}

/** The products that match the filters, in the chosen order. */
export function filterProducts(products: Product[], f: ShopFilters, sort: SortKey): Product[] {
  const q = f.query.trim().toLocaleLowerCase();
  const out = products.filter(
    (p) =>
      (q === '' || `${p.name} ${p.shop}`.toLocaleLowerCase().includes(q)) &&
      (f.category === 'all' || p.category === f.category) &&
      inBand(p.price, f.price) &&
      (!f.freeDelivery || p.freeDelivery) &&
      (!f.shipsThisWeek || p.shipsThisWeek) &&
      (!f.fourStars || p.rating >= 4)
  );
  if (sort === 'price-low') return [...out].sort((a, b) => a.price - b.price);
  if (sort === 'price-high') return [...out].sort((a, b) => b.price - a.price);
  if (sort === 'rating') return [...out].sort((a, b) => b.rating - a.rating);
  return out;
}

/** One chip per active filter, each with the change that removes it. */
export function activeFilterChips(f: ShopFilters): { id: string; label: string; clear: Partial<ShopFilters> }[] {
  const chips: { id: string; label: string; clear: Partial<ShopFilters> }[] = [];
  if (f.category !== 'all') chips.push({ id: 'category', label: PRODUCT_CATEGORIES.find((c) => c.value === f.category)?.label ?? f.category, clear: { category: 'all' } });
  if (f.price !== 'any') chips.push({ id: 'price', label: PRICE_BANDS.find((b) => b.value === f.price)?.label ?? f.price, clear: { price: 'any' } });
  if (f.freeDelivery) chips.push({ id: 'free', label: 'Free delivery', clear: { freeDelivery: false } });
  if (f.shipsThisWeek) chips.push({ id: 'week', label: 'Ships this week', clear: { shipsThisWeek: false } });
  if (f.fourStars) chips.push({ id: 'stars', label: '4 stars and up', clear: { fourStars: false } });
  return chips;
}

export const usd = (n: number) => `$${n.toLocaleString('en-US')}`;
