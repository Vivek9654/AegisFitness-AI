import { getFood, listFoods } from '../services/foodCatalogService.js';

export async function getFoods(request, response) {
  response.json({ data: await listFoods(request.validated.query) });
}

export async function getFoodByKey(request, response) {
  response.json({ data: await getFood(request.validated.params.foodKey) });
}
