'use strict';

const express = require('express');
const assistantController = require('../controllers/assistantController');
const { authenticate } = require('../middleware/auth');
const { requireRole } = require('../middleware/roles');
const { validateRequest, schemas } = require('../middleware/requestValidation');

const router = express.Router();

router.use(authenticate, requireRole('student'));
router.get('/conversations', assistantController.listConversations);
router.post('/conversations', validateRequest({ body: schemas.emptyBody }), assistantController.createConversation);
router.get(
  '/conversations/:id',
  validateRequest({ params: schemas.sessionIdParams }),
  assistantController.getConversation,
);
router.delete(
  '/conversations/:id',
  validateRequest({ params: schemas.sessionIdParams }),
  assistantController.clearConversation,
);
router.post(
  '/conversations/:id/messages',
  validateRequest({
    params: schemas.sessionIdParams,
    body: schemas.assistantMessage,
  }),
  assistantController.sendMessage,
);

module.exports = router;
