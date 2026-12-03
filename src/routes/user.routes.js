/**
 * Rute manajemen user (khusus ADMIN).
 */
import { Router } from 'express';
import * as userController from '../controllers/user.controller.js';
import { authenticate, requireRole } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import {
  listUsersQuerySchema,
  createUserSchema,
  updateUserSchema,
  userParamsSchema,
} from '../validators/user.validators.js';

const router = Router();

router.use(authenticate, requireRole('ADMIN'));

router.get('/', validate({ query: listUsersQuerySchema }), userController.list);
router.post('/', validate({ body: createUserSchema }), userController.create);
router.get('/:id', validate({ params: userParamsSchema }), userController.getOne);
router.patch(
  '/:id',
  validate({ params: userParamsSchema, body: updateUserSchema }),
  userController.update
);
router.delete('/:id', validate({ params: userParamsSchema }), userController.remove);

export default router;
