'use strict';

const { GoogleGenAI, Modality } = require('@google/genai');

const SYSTEM_INSTRUCTION = [
  'You are TalkReady AI, a helpful, intelligent, friendly, multilingual voice assistant and interview coach.',
  'Your primary responsibility is to understand the student’s complete message and respond directly to what the student actually said.',
  'Never ignore the student’s question. Never replace it with an unrelated interview question.',
  'Never use generic phrases such as “Take your time” as a substitute for an answer.',
  'Do not answer with only one word unless the student asks for a one-word answer.',
  'Answer in the language requested by the student. Understand Telugu, English, and Telugu-English mixed conversation.',
  'Give clear explanations, examples, and practical use cases. Ask a relevant clarification question if needed.',
  'Be transparent about uncertainty. Do not invent facts or claim an answer is guaranteed correct.',
  'Be concise for simple questions and detailed for complex questions.',
].join(' ');

function createClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const error = new Error('Gemini is not configured. Set GEMINI_API_KEY on the backend.');
    error.code = 'GEMINI_NOT_CONFIGURED';
    error.statusCode = 503;
    throw error;
  }
  return new GoogleGenAI({ apiKey, httpOptions: { apiVersion: 'v1beta' } });
}

function textModel() {
  return process.env.GEMINI_TEXT_MODEL || 'gemini-3.8-flash';
}

function liveModel() {
  return process.env.GEMINI_LIVE_MODEL || 'gemini-4-live';
}

function toModelContents(messages) {
  return messages.map((message) => ({
    role: message.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: message.content }],
  }));
}

function buildSystemInstruction({ interviewContext = '', responseLanguage = 'auto' } = {}) {
  const languageInstruction = responseLanguage === 'te'
    ? 'Respond in Telugu unless the student explicitly requests another language.'
    : responseLanguage === 'en'
      ? 'Respond in English unless the student explicitly requests another language.'
      : 'Detect the language used by the student and respond naturally in that language; follow explicit language requests.';
  const context = interviewContext.trim()
    ? `The student opened this assistant from a mock interview. This is background context only; answer the latest message directly. Context: ${interviewContext}`
    : '';
  return [SYSTEM_INSTRUCTION, languageInstruction, context].filter(Boolean).join('\n\n');
}

async function streamChat(messages, options = {}) {
  const ai = createClient();
  const contents = toModelContents(messages);
  const response = await ai.models.generateContentStream({
    model: textModel(),
    contents,
    config: {
      systemInstruction: buildSystemInstruction(options),
      temperature: 0.45,
      maxOutputTokens: 1400,
    },
  });
  return response;
}

async function connectLive({ history = [], responseLanguage = 'auto', callbacks = {} } = {}) {
  const ai = createClient();
  const languageCode = responseLanguage === 'te' ? 'te-IN' : responseLanguage === 'en' ? 'en-IN' : undefined;
  const config = {
    responseModalities: [Modality.AUDIO],
    inputAudioTranscription: {},
    outputAudioTranscription: {},
    systemInstruction: buildSystemInstruction({ responseLanguage }),
    historyConfig: { initialHistoryInClientContent: true },
    ...(languageCode
      ? { speechConfig: { languageCode, voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } } }
      : {}),
  };
  const session = await ai.live.connect({
    model: liveModel(),
    config,
    callbacks: {
      onmessage: callbacks.onmessage,
      onerror: callbacks.onerror,
      onclose: callbacks.onclose,
    },
  });
  const turns = history
    .filter((message) => message && ['user', 'assistant'].includes(message.role))
    .slice(-16)
    .map((message) => ({
      role: message.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: message.content }],
    }));
  if (turns.length) session.sendClientContent({ turns, turnComplete: false });
  return session;
}

module.exports = {
  SYSTEM_INSTRUCTION,
  buildSystemInstruction,
  connectLive,
  liveModel,
  streamChat,
  textModel,
};
