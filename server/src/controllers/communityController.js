import { getLeaderboard, getUserAchievements } from '../services/communityService.js';

export async function leaderboard(request, response) {
  response.json({ data: await getLeaderboard(request.validated.query) });
}

export async function achievements(request, response) {
  response.json({ data: await getUserAchievements(request.auth.userId) });
}
