import express from 'express';
import {
  getFeedbackInviteController,
  submitFeedbackController,
} from '../controllers/feedback.controller.js';

const router = express.Router();

router.get('/:token', getFeedbackInviteController);
router.post('/:token', submitFeedbackController);

export default router;
