import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const css = await readFile(new URL('../src/styles.css', import.meta.url), 'utf8');
const workoutPage = await readFile(new URL('../src/pages/WorkoutInjuryPages.jsx', import.meta.url), 'utf8');
const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');

test('global theme defines the approved dark palette and shared contrast states', () => {
  for (const color of [
    '#080A0F', '#111722', '#151C28', '#22D3EE', '#67E8F9', '#164E63',
    '#F4F7FC', '#A5B0C0', '#778397', '#283241', '#34D399', '#FBBF24', '#FB7185',
  ]) assert.ok(css.includes(color), `expected theme color ${color}`);
  assert.match(css, /\.button-primary[\s\S]*?color:\s*var\(--background\)/);
  assert.match(css, /button:focus-visible[\s\S]*?outline-color:\s*var\(--accent\)/);
  assert.match(css, /@media\s*\(max-width:\s*850px\)/);
  assert.match(css, /@media\s*\(max-width:\s*620px\)/);
});

test('legacy blue and orange accents are removed from screen styling', () => {
  for (const legacyColor of ['#60a5fa', '#334155', '#A78BFA', '#F97316', '#FB923C', '#EA580C', '#F59E0B']) {
    assert.equal(css.toLowerCase().includes(legacyColor.toLowerCase()), false, `legacy color ${legacyColor} remains`);
  }
});

test('exercise catalog and saved plans keep clear Start Exercise actions', () => {
  assert.match(workoutPage, /Start Exercise/);
  assert.match(css, /\.exercise-card\s*>\s*\.button-primary,\s*\.workout-exercise\s*>\s*\.button-primary\s*\{[^}]*min-height:\s*46px/);
  assert.match(css, /\.workout-exercise\s*>\s*\.button-primary[\s\S]*?width:\s*100%/);
});

test('printable reports keep a white paper layout after the screen theme', () => {
  const finalPrintRule = css.lastIndexOf('@media print');
  const finalScreenRule = css.lastIndexOf('Shared layout refinement');
  assert.ok(finalPrintRule > finalScreenRule, 'print overrides must follow screen theme overrides');
});

test('browser chrome uses the same background as the application theme', () => {
  assert.match(html, /name="theme-color"\s+content="#080A0F"/);
});
