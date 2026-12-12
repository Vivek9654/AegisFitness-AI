import { createDietRecommendation, createWorkoutRecommendation, getRecommendation, listRecommendations } from '../services/recommendationService.js';
import { createProductRecommendations } from '../services/productCatalogService.js';

export async function postWorkoutRecommendation(request, response) {
  response.status(201).json({ data: await createWorkoutRecommendation(request.auth.userId) });
}
export async function postDietRecommendation(request, response) {
  response.status(201).json({ data: await createDietRecommendation(request.auth.userId, request.validated.body) });
}
export async function postProductRecommendation(request, response) {
  response.status(201).json({ data: await createProductRecommendations(request.auth.userId) });
}
export async function getRecommendationHistory(request, response) {
  response.json({ data: await listRecommendations(request.auth.userId, request.validated.query) });
}
export async function getRecommendationById(request, response) {
  response.json({ data: await getRecommendation(request.auth.userId, request.validated.params.recommendationId) });
}
