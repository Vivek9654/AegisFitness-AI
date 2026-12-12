import '../config/env.js';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { Exercise, Food, InjuryRule, Product } from '../models/index.js';

const dataPath = (name) => fileURLToPath(new URL(`../../data/${name}`, import.meta.url));

async function readSeedFile(name) {
  return JSON.parse(await readFile(dataPath(name), 'utf8'));
}

async function upsertSeedData(Model, records, key) {
  for (const record of records) await new Model(record).validate();
  const operations = records.map((record) => ({
    updateOne: {
      filter: { [key]: record[key] },
      update: { $set: record },
      upsert: true,
      runValidators: true,
    },
  }));
  return operations.length ? Model.bulkWrite(operations, { ordered: true, timestamps: false }) : null;
}

let phase = 'reading reference data';

async function main() {
  const [exercises, foods, products, injuryRules] = await Promise.all([
    readSeedFile('exercises.json'), readSeedFile('foods.json'),
    readSeedFile('products.json'), readSeedFile('injuryRules.json'),
  ]);
  phase = 'connecting to MongoDB Atlas';
  await connectDatabase();
  phase = 'validating and upserting reference data';
  const results = await Promise.all([
    upsertSeedData(Exercise, exercises, 'slug'),
    upsertSeedData(Food, foods, 'slug'),
    upsertSeedData(Product, products.map((product) => ({ ...product, type: product.category === 'Accessories' ? 'accessory' : 'equipment', status: 'active', available: true })), 'slug'),
    upsertSeedData(InjuryRule, injuryRules, 'key'),
  ]);

  console.log('Reference data upsert completed (records are keyed to avoid duplicates):');
  console.log(`Exercises: ${results[0].upsertedCount} inserted, ${results[0].modifiedCount} updated`);
  console.log(`Foods: ${results[1].upsertedCount} inserted, ${results[1].modifiedCount} updated`);
  console.log(`Products: ${results[2].upsertedCount} inserted, ${results[2].modifiedCount} updated (vendor prices are simulated)`);
  console.log(`Injury rules: ${results[3].upsertedCount} inserted, ${results[3].modifiedCount} updated`);
}

try {
  await main();
} catch (error) {
  console.error(`Seed failed while ${phase} (${error?.name ?? 'Error'}).`);
  if (phase === 'connecting to MongoDB Atlas') {
    console.error('Check the configured MONGODB_URI, Atlas IP access list, and database user permissions. URI values are not logged.');
  }
  process.exitCode = 1;
} finally {
  await disconnectDatabase().catch(() => {});
}
