import express from 'express';
import { retryDeliveryController } from '../controllers/delivery.controller.js';
import { authMiddleware } from '../middleware/auth.middleware.js';
import { roleMiddleware } from '../middleware/role.middleware.js';

const router = express.Router();

router.post('/:id/retry', authMiddleware, roleMiddleware(['ADMIN', 'SUPER_ADMIN']), retryDeliveryController);

export default router;
