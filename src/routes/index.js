/**
 * Router API (/api).
 *
 * Setiap tahap menambahkan router modulnya di sini sehingga app.js tetap tipis.
 */
import { Router } from 'express';
import healthRoutes from './health.routes.js';
import authRoutes from './auth.routes.js';
import userRoutes from './user.routes.js';

const apiRouter = Router();

apiRouter.use('/', healthRoutes);
apiRouter.use('/auth', authRoutes);
// Manajemen user khusus ADMIN (guard role terpasang di dalam router-nya).
apiRouter.use('/admin/users', userRoutes);

export default apiRouter;
