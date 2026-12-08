'use strict';

const AssistantConversation = require('../models/AssistantConversation');
const geminiService = require('../services/geminiService');
const { ok } = require('../utils/apiResponse');

function controllerError(code, message, statusCode = 400) {
  const error = new Error(message);
  error.code = code;
  error.statusCode = statusCode;
  return error;
}

function asyncHandler(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

const createConversation = asyncHandler(async (req, res) => {
  const conversation = await AssistantConversation.create({
    userId: req.user._id,
  });
  return ok(res, conversation, 201);
});

const listConversations = asyncHandler(async (req, res) => {
  const conversations = await AssistantConversation.find({ userId: req.user._id })
    .select('title updatedAt')
    .sort({ updatedAt: -1 })
    .limit(50)
    .lean();
  return ok(res, conversations);
});

const getConversation = asyncHandler(async (req, res) => {
  const conversation = await AssistantConversation.findOne({
    _id: req.params.id,
    userId: req.user._id,
  }).lean();
  if (!conversation) {
    throw controllerError('CONVERSATION_NOT_FOUND', 'Conversation not found.', 404);
  }
  return ok(res, conversation);
});

const clearConversation = asyncHandler(async (req, res) => {
  const conversation = await AssistantConversation.findOneAndUpdate(
    { _id: req.params.id, userId: req.user._id },
    { $set: { title: 'New chat', messages: [] } },
    { new: true, runValidators: true },
  );
  if (!conversation) {
    throw controllerError('CONVERSATION_NOT_FOUND', 'Conversation not found.', 404);
  }
  return ok(res, conversation);
});

const sendMessage = asyncHandler(async (req, res) => {
  const conversation = await AssistantConversation.findOne({
    _id: req.params.id,
    userId: req.user._id,
  });
  if (!conversation) {
    throw controllerError('CONVERSATION_NOT_FOUND', 'Conversation not found.', 404);
  }
  if (conversation.messages.length >= 100) {
    throw controllerError(
      'CONVERSATION_LIMIT',
      'This conversation has reached its message limit. Start a new chat.',
      409,
    );
  }

  const userMessage = req.body.content.trim();
  let history = conversation.messages
    .slice(-18)
    .map(({ role, content }) => ({ role, content }));
  while (
    history.length &&
    history.reduce((total, message) => total + message.content.length, userMessage.length) > 10000
  ) {
    history = history.slice(2);
  }
  history.push({ role: 'user', content: userMessage });
  let stream;
  try {
    stream = await geminiService.streamChat(history, {
      interviewContext: req.body.interviewContext || '',
      responseLanguage: req.body.responseLanguage || 'auto',
    });
  } catch (error) {
    throw controllerError(
      error.code || 'GEMINI_UNAVAILABLE',
      error.code === 'GEMINI_NOT_CONFIGURED'
        ? error.message
        : 'Gemini could not start a response. Check backend Gemini configuration and try again.',
      503,
    );
  }

  res.status(200).set({
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  let generatedText = '';
  const sendEvent = (name, data) => {
    if (!res.destroyed) {
      res.write(`event: ${name}\ndata: ${JSON.stringify(data)}\n\n`);
    }
  };
  try {
    for await (const chunk of stream) {
      if (res.destroyed) break;
      const delta = typeof chunk.text === 'string' ? chunk.text : '';
      if (!delta) continue;
      if (generatedText.length + delta.length > 10000) {
        throw controllerError('AI_RESPONSE_TOO_LONG', 'The AI response exceeded the message size limit.', 503);
      }
      generatedText += delta;
      sendEvent('delta', { text: delta });
    }
    generatedText = generatedText.trim();
    if (res.destroyed) return;
    if (!generatedText) {
      throw controllerError('AI_EMPTY_RESPONSE', 'Gemini returned no response.', 503);
    }
    conversation.messages.push(
      { role: 'user', content: userMessage },
      { role: 'assistant', content: generatedText },
    );
    if (conversation.messages.length === 2) {
      conversation.title = userMessage.slice(0, 77).trim() || 'New chat';
      if (userMessage.length > 77) {
        conversation.title += '...';
      }
    }
    await conversation.save();
    sendEvent('complete', {
      title: conversation.title,
      updatedAt: conversation.updatedAt,
    });
  } catch (error) {
    sendEvent('error', {
      code: error.code || 'AI_UNAVAILABLE',
      message:
        error.statusCode && error.statusCode < 500
          ? error.message
          : 'The AI response could not be completed or saved. Please try again.',
    });
  } finally {
    res.end();
  }
});

module.exports = {
  createConversation,
  listConversations,
  getConversation,
  clearConversation,
  sendMessage,
};
