'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { buildSystemInstruction, SYSTEM_INSTRUCTION } = require('../services/geminiService');

test('Gemini system instruction directs relevant multilingual assistant answers', () => {
  assert.match(SYSTEM_INSTRUCTION, /Never ignore the student’s question/);
  assert.match(SYSTEM_INSTRUCTION, /Telugu, English, and Telugu-English/);
  const telugu = buildSystemInstruction({ responseLanguage: 'te' });
  assert.match(telugu, /Respond in Telugu/);
  const context = buildSystemInstruction({
    interviewContext: 'What is a closure?',
    responseLanguage: 'en',
  });
  assert.match(context, /answer the latest message directly/);
  assert.match(context, /Respond in English/);
});
