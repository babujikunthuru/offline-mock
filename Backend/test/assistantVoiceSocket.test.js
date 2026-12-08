'use strict';

const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const test = require('node:test');
const AssistantConversation = require('../models/AssistantConversation');
const { registerAssistantVoiceSocket } = require('../sockets/assistantVoiceSocket');

test('authenticated assistant voice turns stream PCM and persist both transcripts once', async () => {
  const originalFindOne = AssistantConversation.findOne;
  const studentId = new mongoose.Types.ObjectId();
  const conversationId = new mongoose.Types.ObjectId();
  const conversation = {
    _id: conversationId,
    userId: studentId,
    title: 'New chat',
    messages: [],
    updatedAt: new Date(),
    async save() { this.updatedAt = new Date(); return this; },
  };
  AssistantConversation.findOne = async (filter) => (
    String(filter.userId) === String(studentId) ? conversation : null
  );

  const connected = {};
  let liveCallbacks;
  const liveSession = {
    sendClientContent: (value) => { connected.history = value; },
    sendRealtimeInput: (value) => { connected.audio = value; },
    close: () => { connected.closed = true; },
  };
  const service = {
    liveModel: () => 'test-live',
    async connectLive(options) {
      liveCallbacks = options.callbacks;
      return liveSession;
    },
  };
  const ioHandlers = new Map();
  const io = { on: (event, handler) => ioHandlers.set(event, handler) };
  registerAssistantVoiceSocket(io, service);
  const socketHandlers = new Map();
  const sent = [];
  const socket = {
    connected: true,
    data: { user: { _id: studentId } },
    on: (event, handler) => socketHandlers.set(event, handler),
    emit: (event, payload) => sent.push({ event, payload }),
  };
  ioHandlers.get('connection')(socket);

  const started = await new Promise((resolve) => {
    socketHandlers.get('assistant:voice:start')({
      conversationId: String(conversationId),
      responseLanguage: 'auto',
    }, resolve);
  });
  assert.equal(started.ok, true);

  socketHandlers.get('assistant:voice:audio')(Buffer.alloc(640, 2));
  assert.equal(connected.audio.audio.mimeType, 'audio/pcm;rate=16000');

  liveCallbacks.onmessage({ serverContent: {
    inputTranscription: { text: 'Explain machine learning.' },
    outputTranscription: { text: 'Machine learning learns patterns from data.' },
    modelTurn: { parts: [{ inlineData: { data: Buffer.from([1, 0]).toString('base64') } }] },
    turnComplete: true,
  } });
  await new Promise((resolve) => setImmediate(resolve));

  assert.deepEqual(conversation.messages.map(({ role, content }) => ({ role, content })), [
    { role: 'user', content: 'Explain machine learning.' },
    { role: 'assistant', content: 'Machine learning learns patterns from data.' },
  ]);
  assert.equal(sent.some(({ event }) => event === 'assistant:voice:audio'), true);
  assert.equal(sent.some(({ event }) => event === 'assistant:voice:turn'), true);

  await new Promise((resolve) => socketHandlers.get('assistant:voice:stop')(resolve));
  assert.equal(connected.closed, true);
  AssistantConversation.findOne = originalFindOne;
});

test('assistant voice validates user-scoped conversation and refuses parallel sessions', async () => {
  const originalFindOne = AssistantConversation.findOne;
  const studentId = new mongoose.Types.ObjectId();
  AssistantConversation.findOne = async () => null;
  let onConnection;
  registerAssistantVoiceSocket({ on: (_event, handler) => { onConnection = handler; } }, {
    connectLive: async () => { throw new Error('Should not connect without an owned conversation.'); },
  });
  const handlers = new Map();
  const socket = {
    connected: true,
    data: { user: { _id: studentId } },
    on: (event, handler) => handlers.set(event, handler),
    emit() {},
  };
  onConnection(socket);
  const response = await new Promise((resolve) => handlers.get('assistant:voice:start')({
    conversationId: String(new mongoose.Types.ObjectId()),
    responseLanguage: 'en',
  }, resolve));
  assert.equal(response.ok, false);
  assert.equal(response.error.code, 'CONVERSATION_NOT_FOUND');
  AssistantConversation.findOne = originalFindOne;
});
