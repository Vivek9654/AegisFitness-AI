import { getDashboard } from '../services/dashboardService.js';

export async function getDashboardSummary(request, response) {
  response.json({ data: await getDashboard(request.auth.userId) });
}
