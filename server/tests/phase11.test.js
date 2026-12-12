import test from 'node:test';
import assert from 'node:assert/strict';
import { rankProducts } from '../src/services/productCatalogService.js';

test('Phase 11 product scoring is deterministic and gives activity, goal, and skill matches explicit reasons', () => {
  const assessment = { activityName: 'gym', fitnessGoal: 'muscle-gain', skillLevel: 'beginner', availableEquipment: [] };
  const matched = { _id: 'b', name: 'Strength set', activityTypes: ['gym'], skillLevels: ['beginner'], recommendationTags: ['muscle-gain'], status: 'active', available: true };
  const general = { _id: 'a', name: 'General bottle', activityTypes: [], skillLevels: ['advanced'], recommendationTags: [], status: 'active', available: true };
  const run = () => rankProducts([general, matched], assessment);
  const result = run();
  assert.deepEqual(result.map(({ product }) => product.name), ['Strength set', 'General bottle']);
  assert.deepEqual(run().map(({ score }) => score), result.map(({ score }) => score));
  assert.match(result[0].reasons.join(' '), /activity|goal tag|skill level/i);
});

test('Phase 11 product ranking excludes inactive and unavailable catalog entries', () => {
  const assessment = { activityName: 'gym', fitnessGoal: 'general-fitness', skillLevel: 'beginner', availableEquipment: [] };
  const result = rankProducts([
    { _id: 'a', name: 'Inactive', status: 'inactive', available: true },
    { _id: 'b', name: 'Unavailable', status: 'active', available: false },
    { _id: 'c', name: 'Available', status: 'active', available: true, activityTypes: ['gym'], skillLevels: ['beginner'], recommendationTags: [] },
  ], assessment);
  assert.deepEqual(result.map(({ product }) => product.name), ['Available']);
});
