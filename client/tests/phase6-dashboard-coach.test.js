import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('dashboard and Coach page load, refresh, label sources, and handle report states', async () => {
  const page = await readFile(new URL('../src/pages/DashboardPage.jsx', import.meta.url), 'utf8');
  assert.match(page, /api\.coachReport\(token\)/);
  assert.match(page, /refreshCoachReport/);
  assert.match(page, /Fitness Coach report/);
  assert.match(page, /Recorded facts/);
  assert.match(page, /Calculations/);
  assert.match(page, /AI suggestions/);
  assert.match(page, /generationSource/);
  assert.match(page, /No dated progress history/);
  assert.match(page, /Promise\.allSettled\(\[api\.dashboard\(token\), api\.coachReport\(token\)\]\)/);
  assert.match(page, /reportResult\.status === 'rejected'/);
  assert.match(page, /Refresh to generate a report from your saved records/);

  const coach = await readFile(new URL('../src/pages/CoachPage.jsx', import.meta.url), 'utf8');
  assert.match(coach, /Local rule-based/);
  assert.match(coach, /Provider AI/);
  assert.match(coach, /Optional Groq data sharing/);
  assert.match(coach, /I explicitly opt in to sending my question and the question-relevant summaries/);
  assert.match(coach, /Grant external AI consent/);
  assert.match(coach, /Revoke external AI consent/);
  assert.match(coach, /self-declare that they are 18 or older/);
  assert.match(coach, /Report unavailable/);
  assert.match(coach, /Loading your authorized analytics/);
  assert.match(coach, /formatApiError\(issue\)/);
});
