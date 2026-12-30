import test from 'node:test';
import assert from 'node:assert/strict';
import { TtlCache } from '../src/services/cache.js';

test('stores and retrieves values before expiry', () => {
  const cache = new TtlCache({ ttlMs: 60000, maxEntries: 10 });
  assert.equal(cache.get('a'), undefined);
  cache.set('a', { value: 1 });
  assert.deepEqual(cache.get('a'), { value: 1 });
});

test('expires entries after TTL', async () => {
  const cache = new TtlCache({ ttlMs: 15, maxEntries: 10 });
  cache.set('a', 42);
  assert.equal(cache.get('a'), 42);
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(cache.get('a'), undefined);
  assert.equal(cache.size, 0);
});

test('evicts least recently used entry when max entries is exceeded', () => {
  const cache = new TtlCache({ ttlMs: 60000, maxEntries: 2 });
  cache.set('a', 1);
  cache.set('b', 2);
  assert.equal(cache.get('a'), 1);
  cache.set('c', 3);

  assert.equal(cache.size, 2);
  assert.equal(cache.get('b'), undefined);
  assert.equal(cache.get('a'), 1);
  assert.equal(cache.get('c'), 3);
});

test('disabled cache (ttlMs = 0) never stores values', () => {
  const cache = new TtlCache({ ttlMs: 0, maxEntries: 10 });
  cache.set('a', 1);
  assert.equal(cache.get('a'), undefined);
  assert.equal(cache.size, 0);
});

test('clear removes all entries', () => {
  const cache = new TtlCache({ ttlMs: 60000, maxEntries: 10 });
  cache.set('a', 1);
  cache.set('b', 2);
  cache.clear();
  assert.equal(cache.size, 0);
  assert.equal(cache.get('a'), undefined);
});
