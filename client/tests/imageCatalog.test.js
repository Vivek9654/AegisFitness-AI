import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { imageCatalog, imageFor } from '../src/data/imageCatalog.js';

test('catalog image paths are explicitly keyed to every current reference slug', () => {
  assert.equal(Object.keys(imageCatalog.exercise).length, 19);
  assert.equal(Object.keys(imageCatalog.food).length, 24);
  assert.equal(Object.keys(imageCatalog.product).length, 10);
  assert.equal(Object.keys(imageCatalog.yoga).length, 6);
  for (const [kind, items] of Object.entries(imageCatalog)) {
    for (const [key, path] of Object.entries(items)) {
      const directory = kind === 'exercise' ? 'exercises' : kind === 'food' ? 'foods' : kind === 'product' ? 'products' : 'yoga';
      const filenameKey = key === 'downward-facing-dog' ? 'downward-dog' : key === 'yoga-cat-cow' ? 'cat-cow' : key;
      assert.ok(path.startsWith(`/images/${directory}/`));
      assert.ok(path.includes(filenameKey));
    }
  }
  assert.equal(imageFor('exercise', 'unknown-movement'), null);
  assert.equal(imageFor('food', 'unknown-food'), null);
});

test('every exact catalog image path resolves to a real optimized JPEG asset', async () => {
  for (const [kind, items] of Object.entries(imageCatalog)) {
    for (const [key, assetPath] of Object.entries(items)) {
      const file = new URL(`../public/${assetPath.slice(1)}`, import.meta.url);
      const bytes = await readFile(file);
      assert.ok(bytes.length > 10_000, `${kind}:${key} should not be an empty placeholder`);
      assert.equal(bytes[0], 0xff, `${kind}:${key} should have a JPEG SOI marker`);
      assert.equal(bytes[1], 0xd8, `${kind}:${key} should have a JPEG SOI marker`);
      assert.equal(bytes.at(-2), 0xff, `${kind}:${key} should have a JPEG EOI marker`);
      assert.equal(bytes.at(-1), 0xd9, `${kind}:${key} should have a JPEG EOI marker`);
    }
  }
});
