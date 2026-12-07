'use strict';

const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const test = require('node:test');

const AssistantConversation = require('../models/AssistantConversation');
const User = require('../models/User');
const aiBridgeService = require('../services/aiBridgeService');
const assistantRoutes = require('../routes/assistantRoutes');
const { errorHandler } = require('../middleware/errorHandler');

test('assistant conversations are user-scoped and save actual streamed responses', async () => {
  const originalSecret = process.env.JWT_SECRET;
  const originalUserFindById = User.findById;
  const originals = {
    create: AssistantConversation.create,
    find: AssistantConversation.find,
    findOne: AssistantConversation.findOne,
    findOneAndUpdate: AssistantConversation.findOneAndUpdate,
    chatStream: aiBridgeService.chatStream,
  };
  process.env.JWT_SECRET = 'assistant-route-test-secret';
  const student = { _id: new mongoose.Types.ObjectId(), role: 'student', authVersion: 0 };
  const otherStudent = { _id: new mongoose.Types.ObjectId(), role: 'student', authVersion: 0 };
  const conversations = new Map();
  User.findById = async (id) => (
    [student, otherStudent].find((user) => String(user._id) === String(id)) || null
  );

  function makeConversation(data) {
    const conversation = {
      _id: new mongoose.Types.ObjectId(),
      title: 'New chat',
      messages: [],
      ...data,
      updatedAt: new Date(),
      async save() {
        this.updatedAt = new Date();
        conversations.set(String(this._id), this);
        return this;
      },
    };
    conversations.set(String(conversation._id), conversation);
    return conversation;
  }

  AssistantConversation.create = async (data) => makeConversation(data);
  AssistantConversation.findOne = (filter) => {
    const conversation = conversations.get(String(filter._id));
    const result = conversation && String(conversation.userId) === String(filter.userId)
      ? conversation
      : null;
    return {
      lean: async () => result,
      then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
    };
  };
  AssistantConversation.findOneAndUpdate = async (filter, update) => {
    const conversation = conversations.get(String(filter._id));
    if (!conversation || String(conversation.userId) !== String(filter.userId)) return null;
    Object.assign(conversation, update.$set);
    await conversation.save();
    return conversation;
  };
  AssistantConversation.find = (filter) => {
    let rows = [...conversations.values()].filter(
      (conversation) => String(conversation.userId) === String(filter.userId),
    );
    return {
      select() { return this },
      sort() { rows = rows.reverse(); return this },
      limit(count) { rows = rows.slice(0, count); return this },
      lean: async () => rows,
    };
  };
  aiBridgeService.chatStream = async () => ({
    available: true,
    response: new Response(
      'data: {"delta":"A closure"}\n\ndata: {"delta":" captures its scope."}\n\n',
      { headers: { 'Content-Type': 'text/event-stream' } },
    ),
    close() {},
  });

  const app = express();
  app.use(express.json());
  app.use('/api/assistant', assistantRoutes);
  app.use(errorHandler);
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}/api/assistant`;
  const tokenFor = (user) => jwt.sign(
    { id: String(user._id), role: user.role },
    process.env.JWT_SECRET,
  );

  try {
    const createdResponse = await fetch(`${url}/conversations`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenFor(student)}`,
        'Content-Type': 'application/json',
      },
      body: '{}',
    });
    assert.equal(createdResponse.status, 201);
    const created = (await createdResponse.json()).data;
    const conversationId = String(created._id);

    const streamResponse = await fetch(`${url}/conversations/${conversationId}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenFor(student)}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        content: 'Explain closures.',
        interviewContext: 'What is a closure?',
        responseLanguage: 'te',
      }),
    });
    const stream = await streamResponse.text();
    assert.equal(streamResponse.status, 200);
    assert.match(stream, /A closure/);
    assert.match(stream, /event: complete/);
    assert.deepEqual(
      conversations.get(conversationId).messages.map(({ role, content }) => ({ role, content })),
      [
        { role: 'user', content: 'Explain closures.' },
        { role: 'assistant', content: 'A closure captures its scope.' },
      ],
    );

    const otherUserResponse = await fetch(`${url}/conversations/${conversationId}`, {
      headers: { Authorization: `Bearer ${tokenFor(otherStudent)}` },
    });
    assert.equal(otherUserResponse.status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    process.env.JWT_SECRET = originalSecret;
    User.findById = originalUserFindById;
    AssistantConversation.create = originals.create;
    AssistantConversation.find = originals.find;
    AssistantConversation.findOne = originals.findOne;
    AssistantConversation.findOneAndUpdate = originals.findOneAndUpdate;
    aiBridgeService.chatStream = originals.chatStream;
  }
});
