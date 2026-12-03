/**
 * Auth controller: tipis — parse request, panggil service, kirim response.
 * Refresh token tidak pernah muncul di body, hanya di cookie httpOnly.
 */
import { asyncHandler } from '../utils/asyncHandler.js';
import { ok } from '../utils/respond.js';
import * as authService from '../services/auth.service.js';
import { ACCESS_TOKEN_MS } from '../services/token.service.js';
import { setRefreshCookie, clearAuthCookies, readToken } from '../utils/cookies.js';

/** POST /api/auth/login */
export const login = asyncHandler(async (req, res) => {
  const { user, tokens } = await authService.login({
    email: req.body.email,
    password: req.body.password,
    ip: req.ip,
  });

  setRefreshCookie(res, tokens);

  return ok(res, {
    user,
    accessToken: tokens.accessToken,
    tokenType: 'Bearer',
    expiresIn: Math.round(ACCESS_TOKEN_MS / 1000),
  });
});

/** POST /api/auth/refresh — rotasi refresh token + access token baru */
export const refresh = asyncHandler(async (req, res) => {
  const refreshToken = readToken(req, 'refresh');
  const { user, tokens } = await authService.refreshSession(refreshToken);

  setRefreshCookie(res, tokens);

  return ok(res, {
    user,
    accessToken: tokens.accessToken,
    tokenType: 'Bearer',
    expiresIn: Math.round(ACCESS_TOKEN_MS / 1000),
  });
});

/** POST /api/auth/logout — cabut sesi (cookie maupun semua sesi user) */
export const logout = asyncHandler(async (req, res) => {
  const refreshToken = readToken(req, 'refresh');
  const { revoked } = await authService.logoutSession({
    refreshToken,
    userId: req.user?.id,
  });

  clearAuthCookies(res);

  return ok(res, { loggedOut: true, revokedSessions: revoked });
});

/** GET /api/auth/me */
export const me = asyncHandler(async (req, res) => {
  const user = await authService.getProfile(req.user.id);
  return ok(res, { user });
});

export default { login, refresh, logout, me };
