import { getExercise, listExercises } from '../services/exerciseCatalogService.js';
export async function getExercises(request, response) { response.json({ data: await listExercises(request.validated.query) }); }
export async function getExerciseByKey(request, response) { response.json({ data: await getExercise(request.validated.params.exerciseKey) }); }
