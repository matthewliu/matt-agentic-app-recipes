import { faqJsonLd, itemListJsonLd, offersJsonLd, pageMetadata, serializeJsonLd } from './metadata';

jest.mock('@/components/ui/shell/nav-items', () => ({ appName: 'Demo app', navItems: [], publicNavItems: [] }));

test('JSON-LD cannot close its script element', () => {
  const json = serializeJsonLd({ text: 'a </script><script>alert(1)</script> & b \u2028' });
  expect(json).not.toMatch(/<|>/);
  expect(json).toContain('\\u003c/script\\u003e\\u003cscript\\u003e');
  expect(JSON.parse(json)).toEqual({ text: 'a </script><script>alert(1)</script> & b \u2028' });
});

test('page metadata sets title, description, and link previews', () => {
  const meta = pageMetadata({ title: 'Pricing', description: 'Plans for teams of any size.' });
  expect(meta.title).toBe('Pricing · Demo app');
  expect(meta.description).toBe('Plans for teams of any size.');
  expect(meta.openGraph).toMatchObject({ title: 'Pricing · Demo app', type: 'website', siteName: 'Demo app' });
  expect(meta.twitter).toMatchObject({ card: 'summary' });
});

test('page metadata writes no robots or canonical tags; the host owns indexing', () => {
  const meta = pageMetadata({ title: 'Market', description: 'Demo listings.', image: { url: '/og.png', alt: 'Demo' } }) as Record<string, unknown>;
  expect(meta).not.toHaveProperty('robots');
  expect(meta).not.toHaveProperty('alternates');
  expect(meta.twitter).toMatchObject({ card: 'summary_large_image' });
});

test('structured data builders use schema.org types', () => {
  expect(faqJsonLd([{ question: 'Q?', answer: 'A.' }])).toMatchObject({ '@type': 'FAQPage', mainEntity: [{ name: 'Q?' }] });
  expect(itemListJsonLd('Listings', [{ name: 'One' }, { name: 'Two', url: '/market/two' }]).itemListElement).toEqual([
    { '@type': 'ListItem', position: 1, name: 'One' },
    { '@type': 'ListItem', position: 2, name: 'Two', url: '/market/two' },
  ]);
  expect(offersJsonLd('Demo app', [{ name: 'Team', price: 12, currency: 'USD' }]).offers[0]).toMatchObject({ price: '12.00', priceCurrency: 'USD' });
  expect(offersJsonLd('Demo app', [{ name: 'Team', price: 12, currency: 'USD', unit: 'per user per month' }]).offers[0]?.priceSpecification).toEqual({
    '@type': 'UnitPriceSpecification',
    price: '12.00',
    priceCurrency: 'USD',
    unitText: 'per user per month',
  });
});
