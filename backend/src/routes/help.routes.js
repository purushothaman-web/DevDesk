import express from 'express';
import {
  listArticlesController,
  createArticleController,
  updateArticleStatusController,
} from '../controllers/help.controller.js';
import { authMiddleware } from '../middleware/auth.middleware.js';
import { roleMiddleware } from '../middleware/role.middleware.js';

const router = express.Router();

router.get('/articles', authMiddleware, listArticlesController);
router.post('/articles', authMiddleware, roleMiddleware(['AGENT', 'ADMIN', 'SUPER_ADMIN']), createArticleController);
router.patch('/articles/:id/status', authMiddleware, roleMiddleware(['AGENT', 'ADMIN', 'SUPER_ADMIN']), updateArticleStatusController);

export default router;
