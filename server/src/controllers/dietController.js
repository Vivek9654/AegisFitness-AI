import { generateDietPlan, getDietPlan, listDietPlans } from '../services/dietRecommendationService.js';

export async function postDietPlan(request, response) {
  response.status(201).json({ data: await generateDietPlan(request.auth.userId, request.validated.body) });
}

export async function getDietHistory(request, response) {
  response.json({ data: await listDietPlans(request.auth.userId, request.validated.query.limit) });
}

export async function getDietPlanById(request, response) {
  response.json({ data: await getDietPlan(request.auth.userId, request.validated.params.dietPlanId) });
}
