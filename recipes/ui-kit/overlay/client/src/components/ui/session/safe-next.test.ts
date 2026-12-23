import { safeNextPath } from './safe-next';

test.each([
  'https://evil.example',
  '//evil.example',
  '/\\evil.example',
  '%2F%2Fevil.example',
  '/%2Fevil.example',
  '/%5Cevil.example',
  'javascript:alert(1)',
  '/home\nSet-Cookie: x',
  '/%0aevil',
  '/%E0%A4%A',
  '%252F%252Fevil.example',
  '/%255Cevil.example',
  '/%25252F%25252Fevil.example',
  `/${'a'.repeat(512)}`,
  '/login',
  '/login?next=%2Ffeed',
  '/login/',
  '',
  null,
  undefined,
])('rejects %p and returns /home', (value) => {
  expect(safeNextPath(value as string | null | undefined)).toBe('/home');
});

test.each(['/feed?tab=new', '/dashboard', '/market/item-3#reviews', '/search?q=a%20b', '/search?q=100%25', '/login-help', `/${'a'.repeat(511)}`])('keeps the same-app path %p', (value) => {
  expect(safeNextPath(value)).toBe(value);
});

test('uses the first value when a query parameter repeats', () => {
  expect(safeNextPath(['/feed', '//evil.example'])).toBe('/feed');
  expect(safeNextPath(['//evil.example', '/feed'])).toBe('/home');
});
