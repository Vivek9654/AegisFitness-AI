const API_BASE_URL = import.meta.env?.VITE_API_BASE_URL ?? '';

export class ApiError extends Error {
  constructor(message, { status = 0, code = 'NETWORK_ERROR', details = [] } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function formatApiError(error) {
  const details = (error?.details ?? []).map(({ field, message }) => `${field ? `${field}: ` : ''}${message}`).filter(Boolean);
  return details.length ? `${error.message} ${details.join(' ')}` : (error?.message ?? 'Something went wrong. Try again.');
}

export async function request(path, { token, method = 'GET', body, query, signal } = {}) {
  const url = new URL(`${API_BASE_URL}${path}`, window.location.origin);
  if (query) Object.entries(query).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
  });
  let response;
  try {
    response = await fetch(url, {
      method,
      signal,
      headers: {
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new ApiError('Could not connect to AegisFit. Check your connection and try again.');
  }
  let payload;
  try { payload = await response.json(); }
  catch { payload = {}; }
  if (!response.ok) {
    const error = payload?.error ?? {};
    if (response.status === 401 && token) window.dispatchEvent(new CustomEvent('aegisfit:unauthorized'));
    throw new ApiError(error.message ?? `Request failed (${response.status}).`, { status: response.status, code: error.code, details: error.details ?? [] });
  }
  return payload?.data;
}

const withQuery = (path, query) => request(path, { query });
const protectedRequest = (token, path, options = {}) => request(path, { ...options, token });
const encoded = (value) => encodeURIComponent(value);

export const api = {
  register: (body) => request('/api/auth/register', { method: 'POST', body }),
  login: (body) => request('/api/auth/login', { method: 'POST', body }),
  logout: (token) => protectedRequest(token, '/api/auth/logout', { method: 'POST' }),
  profile: (token) => protectedRequest(token, '/api/profile'),
  updateProfile: (token, body) => protectedRequest(token, '/api/profile', { method: 'PUT', body }),
  setAgeSelection: (token, isAdult) => protectedRequest(token, '/api/profile/age-selection', { method: 'PUT', body: { isAdult } }),
  dashboard: (token) => protectedRequest(token, '/api/dashboard'),
  coachStatus: (token) => protectedRequest(token, '/api/coach/status'),
  coachReport: (token) => protectedRequest(token, '/api/coach/report'),
  coachChat: (token, body) => protectedRequest(token, '/api/coach/chat', { method: 'POST', body }),
  setCoachConsent: (token, body) => protectedRequest(token, '/api/coach/consent', { method: 'PUT', body }),
  revokeCoachConsent: (token) => protectedRequest(token, '/api/coach/consent', { method: 'DELETE' }),
  leaderboard: (token, query = {}) => protectedRequest(token, `/api/leaderboard?${new URLSearchParams(query)}`),
  achievements: (token) => protectedRequest(token, '/api/achievements'),
  assessments: (token) => protectedRequest(token, '/api/assessments'),
  createAssessment: (token, body) => protectedRequest(token, '/api/assessments', { method: 'POST', body }),
  assessment: (token, id) => protectedRequest(token, `/api/assessments/${encoded(id)}`),
  exercises: (token, query = {}) => protectedRequest(token, `/api/exercises?${new URLSearchParams(query)}`),
  exercise: (token, id) => protectedRequest(token, `/api/exercises/${encoded(id)}`),
  generateWorkout: (token) => protectedRequest(token, '/api/workouts/generate', { method: 'POST', body: {} }),
  workouts: (token) => protectedRequest(token, '/api/workouts'),
  workout: (token, id) => protectedRequest(token, `/api/workouts/${encoded(id)}`),
  injuries: (token) => protectedRequest(token, '/api/injuries'),
  injuryRules: (token) => protectedRequest(token, '/api/injuries/rules'),
  createInjury: (token, body) => protectedRequest(token, '/api/injuries', { method: 'POST', body }),
  updateInjury: (token, id, body) => protectedRequest(token, `/api/injuries/${encoded(id)}`, { method: 'PUT', body }),
  deleteInjury: (token, id) => protectedRequest(token, `/api/injuries/${encoded(id)}`, { method: 'DELETE' }),
  foods: (token, query = {}) => protectedRequest(token, `/api/foods?${new URLSearchParams(query)}`),
  food: (token, id) => protectedRequest(token, `/api/foods/${encoded(id)}`),
  generateDiet: (token, body = {}) => protectedRequest(token, '/api/diet/generate', { method: 'POST', body }),
  diets: (token) => protectedRequest(token, '/api/diet'),
  diet: (token, id) => protectedRequest(token, `/api/diet/${encoded(id)}`),
  progress: (token, query = { limit: 1000 }) => protectedRequest(token, '/api/progress', { query }),
  progressRecord: (token, id) => protectedRequest(token, `/api/progress/${encoded(id)}`),
  createProgress: (token, body) => protectedRequest(token, '/api/progress', { method: 'POST', body }),
  updateProgress: (token, id, body) => protectedRequest(token, `/api/progress/${encoded(id)}`, { method: 'PUT', body }),
  deleteProgress: (token, id) => protectedRequest(token, `/api/progress/${encoded(id)}`, { method: 'DELETE' }),
  recommendations: (token, query = {}) => protectedRequest(token, `/api/recommendations?${new URLSearchParams(query)}`),
  recommendation: (token, id) => protectedRequest(token, `/api/recommendations/${encoded(id)}`),
  recommendWorkout: (token) => protectedRequest(token, '/api/recommendations/workout', { method: 'POST', body: {} }),
  recommendDiet: (token, body = {}) => protectedRequest(token, '/api/recommendations/diet', { method: 'POST', body }),
  recommendProducts: (token) => protectedRequest(token, '/api/recommendations/products', { method: 'POST' }),
  products: (token, query = {}) => protectedRequest(token, `/api/products?${new URLSearchParams(query)}`),
  product: (token, key) => protectedRequest(token, `/api/products/${encoded(key)}`),
  cart: (token) => protectedRequest(token, '/api/cart'),
  addCartItem: (token, body) => protectedRequest(token, '/api/cart', { method: 'POST', body }),
  updateCartItem: (token, id, body) => protectedRequest(token, `/api/cart/${encoded(id)}`, { method: 'PUT', body }),
  removeCartItem: (token, id) => protectedRequest(token, `/api/cart/${encoded(id)}`, { method: 'DELETE' }),
  clearCart: (token) => protectedRequest(token, '/api/cart', { method: 'DELETE' }),
};

export { withQuery };
