import mongoose from 'mongoose';
import Product from '../models/Product.js';
import Activity from '../models/Activity.js';
import Recommendation from '../models/Recommendation.js';
import { AppError } from '../middleware/errorHandler.js';
import { normalizeFitnessGoal } from '../domain/fitnessGoals.js';

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const goalTags = Object.freeze({
  'general-fitness': ['strength', 'cardio', 'mobility'],
  'weight-management': ['cardio'],
  'muscle-gain': ['strength'],
  performance: ['strength', 'racket-sport', 'ball-sport', 'swimming'],
  strength: ['strength'],
  'endurance-cardio': ['cardio', 'racket-sport', 'ball-sport', 'swimming'],
  'mobility-flexibility': ['mobility'],
  'athletic-performance': ['strength', 'racket-sport', 'ball-sport', 'swimming'],
  'weight-gain': ['strength'],
  'balance-coordination': ['mobility', 'balance'],
  'consistency-habit-building': ['strength', 'cardio', 'mobility'],
});
const publicProduct = (product) => ({
  id: String(product._id), slug: product.slug, name: product.name, category: product.category,
  type: product.type, status: product.status, available: product.available,
  activityTypes: product.activityTypes, skillLevels: product.skillLevels,
  basePrice: product.basePrice, offers: product.offers, recommendationTags: product.recommendationTags,
});

export async function listProducts(query = {}) {
  const { category, activityType, skillLevel, maxPrice, search, type, available, status, limit = 20, offset = 0 } = query;
  const filter = { status: status ?? 'active' };
  if (category) filter.category = new RegExp(`^${escapeRegex(category)}$`, 'i');
  if (activityType) filter.activityTypes = activityType.toLowerCase();
  if (skillLevel) filter.skillLevels = skillLevel;
  if (type) filter.type = type;
  if (available !== undefined) filter.available = available === 'true';
  if (maxPrice !== undefined) filter.basePrice = { $lte: maxPrice };
  if (search) filter.$or = ['name', 'category', 'recommendationTags'].map((field) => ({ [field]: new RegExp(escapeRegex(search), 'i') }));
  const [items, total] = await Promise.all([
    Product.find(filter).sort({ name: 1, _id: 1 }).skip(offset).limit(limit).lean(),
    Product.countDocuments(filter),
  ]);
  return { items: items.map(publicProduct), pagination: { total, limit, offset, hasMore: offset + items.length < total } };
}

export async function getProduct(key) {
  const query = mongoose.isValidObjectId(key) ? { _id: key } : { slug: key.toLowerCase() };
  const product = await Product.findOne({ ...query, status: 'active' }).lean();
  if (!product) throw new AppError('Product was not found.', 404, 'PRODUCT_NOT_FOUND');
  return publicProduct(product);
}

export function rankProducts(products, assessment) {
  if (!assessment) return [];
  const available = new Set((assessment.availableEquipment ?? []).map((entry) => entry.toLowerCase()));
  const activity = assessment.activityName?.toLowerCase();
  const fitnessGoal = normalizeFitnessGoal(assessment.fitnessGoal);
  return products.filter((product) => product.status === 'active' && product.available !== false)
    .map((product) => {
      let score = 0;
      const reasons = [];
      if (product.activityTypes?.includes(activity)) { score += 3; reasons.push(`Compatible with the assessed activity (${assessment.activityName}).`); }
      else if (!product.activityTypes?.length) reasons.push('General catalog item without an activity restriction.');
      if (product.skillLevels?.includes(assessment.skillLevel)) { score += 1; reasons.push(`Listed for ${assessment.skillLevel} skill level.`); }
      const matchingTags = (product.recommendationTags ?? []).filter((tag) => (fitnessGoal && tag.includes(fitnessGoal)) || (goalTags[fitnessGoal] ?? []).includes(tag));
      if (matchingTags.length) { score += 2; reasons.push(`Matches the ${fitnessGoal ?? 'selected'} goal tag.`); }
      const requiredEquipment = (product.recommendationTags ?? []).filter((tag) => tag.startsWith('equipment:')).map((tag) => tag.slice(10));
      if (requiredEquipment.some((item) => available.has(item))) { score += 1; reasons.push('Matches equipment recorded in the latest assessment.'); }
      if (!reasons.length) reasons.push('Included as a deterministic catalog suggestion; no specific assessment match was found.');
      return { product, score, reasons };
    }).sort((a, b) => b.score - a.score || a.product.name.localeCompare(b.product.name) || String(a.product._id).localeCompare(String(b.product._id)));
}

export async function createProductRecommendations(userId) {
  const assessment = await Activity.findOne({ userId }).sort({ createdAt: -1, _id: -1 }).lean();
  if (!assessment) throw new AppError('Submit a fitness assessment before requesting product recommendations.', 409, 'ASSESSMENT_REQUIRED');
  const products = await Product.find({ status: 'active', available: true }).lean();
  const ranked = rankProducts(products, assessment);
  const items = ranked.map(({ product, score, reasons }, index) => ({ itemType: 'product', itemId: product._id, rank: index + 1, score, reasons }));
  const recommendation = await Recommendation.create({ userId, type: 'equipment', items, inputSnapshot: {
    recommendationVersion: 'phase11-equipment-v1', assessmentId: String(assessment._id), activityName: assessment.activityName,
    fitnessGoal: normalizeFitnessGoal(assessment.fitnessGoal), skillLevel: assessment.skillLevel, availableEquipment: assessment.availableEquipment ?? [],
    scoringFactors: ['activity compatibility', 'skill level compatibility', 'goal tags', 'available equipment'],
    selectedItems: ranked.map(({ product, score, reasons }, index) => ({ itemId: String(product._id), slug: product.slug, name: product.name, rank: index + 1, score, reasons })),
  } });
  return { recommendation: recommendation.toObject(), products: ranked.map(({ product, score, reasons }, index) => ({ ...publicProduct(product), rank: index + 1, score, reasons })) };
}
