import express from 'express';
import { decideHandoffController } from '../controllers/collaboration.controller.js';
import { authMiddleware } from '../middleware/auth.middleware.js';
import { roleMiddleware } from '../middleware/role.middleware.js';

const router = express.Router();

router.post('/:id/decision', authMiddleware, roleMiddleware(['AGENT']), decideHandoffController);

export default router;
