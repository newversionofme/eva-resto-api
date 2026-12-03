/**
 * Controller manajemen user (khusus ADMIN).
 */
import { asyncHandler } from '../utils/asyncHandler.js';
import { ok, created } from '../utils/respond.js';
import * as userService from '../services/user.service.js';

/** GET /api/admin/users */
export const list = asyncHandler(async (req, res) => {
  const { users, meta } = await userService.listUsers(req.validated.query);
  return ok(res, { users }, meta);
});

/** POST /api/admin/users */
export const create = asyncHandler(async (req, res) => {
  const user = await userService.createUser(req.validated.body);
  return created(res, { user });
});

/** GET /api/admin/users/:id */
export const getOne = asyncHandler(async (req, res) => {
  const user = await userService.getUserById(req.validated.params.id);
  return ok(res, { user });
});

/** PATCH /api/admin/users/:id */
export const update = asyncHandler(async (req, res) => {
  const { user, revokedSessions } = await userService.updateUser(
    req.validated.params.id,
    req.body,
    req.user
  );
  return ok(res, { user, revokedSessions });
});

/** DELETE /api/admin/users/:id */
export const remove = asyncHandler(async (req, res) => {
  const result = await userService.deleteUser(req.validated.params.id, req.user);
  return ok(res, { deleted: true, ...result });
});

export default { list, create, getOne, update, remove };
