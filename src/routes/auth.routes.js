/**
 * Rute autentikasi staf.
 *
 * /login memakai loginLimiter (5 percobaan / 15 menit / IP + email) dan
 * dipasang SESUDAH body parser agar keyGenerator bisa membaca req.body.email.
 */
import { Router } from 'express';
import * as authController from '../controllers/auth.controller.js';
import { validate } from '../middlewares/validate.js';
import { authenticate, optionalAuthenticate } from '../middlewares/auth.js';
import { loginLimiter } from '../middlewares/rateLimiters.js';
import {
  loginSchema,
  refreshSchema,
  logoutSchema,
} from '../validators/auth.validators.js';

const router = Router();

router.post('/login', loginLimiter, validate({ body: loginSchema }), authController.login);

router.post('/refresh', validate({ body: refreshSchema }), authController.refresh);

// Logout sengaja memakai optionalAuthenticate: sesi tetap harus bisa ditutup
// meskipun access token sudah kedaluwarsa.
router.post('/logout', optionalAuthenticate, validate({ body: logoutSchema }), authController.logout);

router.get('/me', authenticate, authController.me);

export default router;
