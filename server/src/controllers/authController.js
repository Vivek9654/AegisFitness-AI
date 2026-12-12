import { loginUser, logoutUser, registerUser } from '../services/authService.js';

export async function register(request, response) {
  const result = await registerUser(request.validated.body);
  response.status(201).json({ data: result });
}

export async function login(request, response) {
  const result = await loginUser(request.validated.body);
  response.json({ data: result });
}

export async function logout(request, response) {
  await logoutUser(request.auth);
  response.json({ data: { message: 'Logged out successfully. The token has been revoked.' } });
}
