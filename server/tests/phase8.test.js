import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../src/app.js';
import { calculateProgressTrends } from '../src/services/progressService.js';
import { progressCreateSchema, progressListQuerySchema, progressParamsSchema, progressUpdateSchema } from '../src/validators/requestSchemas.js';

test('progress validation enforces supported fields, sensible bounds, and valid dates', () => {
  const valid = { completed: true, weightKg: 72.5, repetitions: 12, durationMinutes: 35, measurements: { waistCm: 81 }, date: '2026-01-02T00:00:00.000Z' };
  assert.equal(progressCreateSchema.safeParse(valid).success, true);
  assert.equal(progressCreateSchema.safeParse({ completed: true, weightKg: 0 }).success, false);
  assert.equal(progressCreateSchema.safeParse({ completed: true, durationMinutes: 1441 }).success, false);
  assert.equal(progressCreateSchema.safeParse({ completed: true, date: 'not-a-date' }).success, false);
  assert.equal(progressCreateSchema.safeParse({ completed: true, date: '2099-01-01T00:00:00.000Z' }).success, false);
  assert.equal(progressUpdateSchema.safeParse({}).success, false);
  assert.equal(progressUpdateSchema.safeParse({ completed: false }).success, true);
  assert.equal(progressListQuerySchema.safeParse({ limit: '100' }).success, true);
  assert.equal(progressParamsSchema.safeParse({ progressId: '507f1f77bcf86cd799439011' }).success, true);
  assert.equal(progressParamsSchema.safeParse({ progressId: 'invalid' }).success, false);
});

test('trend analytics select latest and previous actual measurements and compute change', () => {
  const records = [
    { _id: 'a', date: '2026-02-01T00:00:00Z', weightKg: 80, measurements: { waistCm: 90 } },
    { _id: 'b', date: '2026-01-01T00:00:00Z', weightKg: 0, measurements: { waistCm: 100 } },
    { _id: 'c', date: '2026-03-01T00:00:00Z', weightKg: 75 },
  ];
  const result = calculateProgressTrends(records);
  assert.equal(result.recordCount, 3);
  assert.equal(result.metrics.weightKg.latest.value, 75);
  assert.equal(result.metrics.weightKg.previous.value, 80);
  assert.equal(result.metrics.weightKg.change, -5);
  assert.equal(result.metrics.weightKg.percentChange, -6.25);
  assert.equal(result.metrics.waistCm.latest.value, 90);
  assert.equal(result.metrics.waistCm.percentChange, -10);
  assert.equal(calculateProgressTrends([]).recordCount, 0);
  assert.deepEqual(calculateProgressTrends([]).metrics, {});
  assert.equal(calculateProgressTrends([{ _id: 'x', date: new Date(), weightKg: 20 }]).metrics.weightKg.percentChange, null);
});

test('progress and dashboard endpoints require authentication', async (context) => {
  const server = app.listen(0);
  context.after(() => new Promise((resolve) => server.close(resolve)));
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  for (const [path, method] of [['/api/progress', 'GET'], ['/api/progress', 'POST'], ['/api/progress/507f1f77bcf86cd799439011', 'GET'], ['/api/progress/507f1f77bcf86cd799439011', 'PUT'], ['/api/progress/507f1f77bcf86cd799439011', 'DELETE'], ['/api/dashboard', 'GET']]) {
    const response = await fetch(`${base}${path}`, { method, headers: { 'content-type': 'application/json' }, ...(['POST', 'PUT'].includes(method) ? { body: '{}' } : {}) });
    assert.equal(response.status, 401, `${method} ${path}`);
  }
});
