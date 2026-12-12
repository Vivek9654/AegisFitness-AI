import { generateWorkout, getWorkout, listWorkouts } from '../services/workoutRecommendationService.js';
export async function createWorkout(request, response) { response.status(201).json({ data: await generateWorkout(request.auth.userId) }); }
export async function getWorkoutHistory(request, response) { response.json({ data: await listWorkouts(request.auth.userId, request.validated.query.limit) }); }
export async function getWorkoutById(request, response) { response.json({ data: await getWorkout(request.auth.userId, request.validated.params.workoutId) }); }
