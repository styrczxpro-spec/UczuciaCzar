import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveCartItems } from '../netlify/functions/_shared/catalog.mjs';

test('uses trusted prices for all letter, poem, and bottle variants', () => {
  const items = resolveCartItems([
    { productId: 'custom-letter', variantId: 'small', quantity: 1 },
    { productId: 'custom-letter', variantId: 'large', quantity: 1 },
    { productId: 'custom-poem', variantId: 'small', quantity: 1 },
    { productId: 'custom-poem', variantId: 'large', quantity: 1 },
    { productId: 'bottle-letters', variantId: 'three-small', quantity: 1 },
    { productId: 'bottle-letters', variantId: 'one-large', quantity: 1 }
  ]);

  assert.deepEqual(items.map(item => item.unitAmount), [1000, 1500, 800, 1200, 1500, 1800]);
});

test('ignores client-submitted product names and prices', () => {
  const [item] = resolveCartItems([{
    productId: 'custom-letter',
    variantId: 'large',
    quantity: 2,
    name: 'Free letter',
    price: 1,
    unitAmount: 1
  }]);

  assert.equal(item.name, 'List personalizowany — Duży list');
  assert.equal(item.unitAmount, 1500);
  assert.equal(item.quantity, 2);
});

test('accepts fixed gift-set prices without changing them', () => {
  const items = resolveCartItems([
    { productId: 'open-when', quantity: 1 },
    { productId: 'anniversary-set', quantity: 1 },
    { productId: 'comfort-set', quantity: 1 }
  ]);

  assert.deepEqual(items.map(item => item.unitAmount), [12900, 13900, 10900]);
});

test('rejects unknown products, inherited keys, invalid variants, and unsafe quantities', () => {
  for (const item of [
    { productId: '__proto__', variantId: 'toString', quantity: 1 },
    { productId: 'custom-letter', variantId: 'toString', quantity: 1 },
    { productId: 'custom-letter', variantId: 'unknown', quantity: 1 },
    { productId: 'open-when', quantity: 1.5 },
    { productId: 'open-when', quantity: 21 }
  ]) {
    assert.throws(() => resolveCartItems([item]));
  }
  assert.throws(() => resolveCartItems([]));
  assert.throws(() => resolveCartItems(Array.from({ length: 31 }, () => ({ productId: 'open-when', quantity: 1 }))));
});

test('limits saved personalization to known fields and safe lengths', () => {
  const [item] = resolveCartItems([{
    productId: 'custom-letter',
    variantId: 'small',
    quantity: 1,
    personalization: {
      recipient: 'A'.repeat(100),
      dedication: 'B'.repeat(1200),
      ignored: 'not saved'
    }
  }]);

  assert.equal(item.personalization.recipient.length, 80);
  assert.equal(item.personalization.dedication.length, 1000);
  assert.equal('ignored' in item.personalization, false);
});