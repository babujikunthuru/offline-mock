'use strict';

const { performance } = require('node:perf_hooks');

const HEALTH_TIMEOUT_MS = 1000;
const EMBED_TIMEOUT_MS = 5000;
const STT_TIMEOUT_MS = 8000;
const TTS_TIMEOUT_MS = 6000;
const GENERATE_TIMEOUT_MS = 20000;
const CHAT_TIMEOUT_MS = 60000;
const HEALTH_CACHE_MS = 5000;

let healthCache;

function baseUrl() {
  return (process.env.AI_BRIDGE_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '');
}

function unwrapResult(payload) {
  if (payload && payload.success === true && payload.data) {
    return payload.data;
  }
  if (payload && payload.success === false) {
    return null;
  }
  return payload;
}

async function request(path, { method = 'POST', body, timeoutMs }) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${baseUrl()}${path}`, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    if (!response.ok) {
      return null;
    }

    return await response.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

async function health() {
  const now = performance.now();
  const url = baseUrl();
  if (healthCache && healthCache.url === url && healthCache.expiresAt > now) {
    return healthCache.result;
  }
  const rawResult = await request('/ai/health', { method: 'GET', timeoutMs: HEALTH_TIMEOUT_MS });
  const result = unwrapResult(rawResult);
  const healthResult = { available: result !== null };
  healthCache = {
    url,
    result: healthResult,
    expiresAt: performance.now() + HEALTH_CACHE_MS,
  };
  return healthResult;
}

async function embed(texts) {
  if (!Array.isArray(texts) || texts.some((text) => typeof text !== 'string')) {
    return { available: false, vectors: [] };
  }
  try {
    const parsedTexts = await Promise.all(
      texts.map((text) =>
        request('/ai/parse-notes', {
          body: { text, title: 'Embedding' },
          timeoutMs: EMBED_TIMEOUT_MS,
        }),
      ),
    );
    const vectors = parsedTexts.map((raw) => {
      const data = unwrapResult(raw);
      const vector = data?.chunks?.[0]?.embedding;
      return Array.isArray(vector) && vector.length === 384 ? vector : null;
    });
    if (vectors.some((vector) => vector === null)) {
      return { available: false, vectors: [] };
    }
    return { available: true, vectors };
  } catch {
    return { available: false, vectors: [] };
  }
}

async function stt(pcmBuffer) {
  if (!Buffer.isBuffer(pcmBuffer)) {
    return { available: false, text: '', words: [] };
  }
  const rawResult = await request('/ai/transcribe', {
    body: { audioBase64: pcmBuffer.toString('base64'), sampleRate: 16000 },
    timeoutMs: STT_TIMEOUT_MS,
  });
  const result = unwrapResult(rawResult);
  if (!result || typeof result.text !== 'string') {
    return { available: false, text: '', words: [] };
  }
  return {
    available: true,
    text: result.text,
    words: Array.isArray(result.words) ? result.words : [],
  };
}

async function tts(text, speed = 1) {
  if (typeof text !== 'string' || !Number.isFinite(speed) || speed <= 0) {
    return { available: false, audio: Buffer.alloc(0) };
  }
  const rawResult = await request('/ai/synthesize', {
    body: { text, rate: speed, variance: true },
    timeoutMs: TTS_TIMEOUT_MS,
  });
  const result = unwrapResult(rawResult);
  if (!result || typeof result.audioBase64 !== 'string') {
    return { available: false, audio: Buffer.alloc(0) };
  }
  if (
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(
      result.audioBase64,
    )
  ) {
    return { available: false, audio: Buffer.alloc(0) };
  }
  try {
    const audio = Buffer.from(result.audioBase64, 'base64');
    return audio.length
      ? { available: true, audio }
      : { available: false, audio: Buffer.alloc(0) };
  } catch {
    return { available: false, audio: Buffer.alloc(0) };
  }
}

async function generate(prompt, maxTokens = 200) {
  if (typeof prompt !== 'string' || !Number.isInteger(maxTokens) || maxTokens < 1) {
    return { available: false, text: '' };
  }
  const rawResult = await request('/ai/llm-assist', {
    body: {
      chunk: prompt,
      answer: '',
      mode: 'say_it_better',
      missedKeywords: [],
      style: 'Standard',
    },
    timeoutMs: GENERATE_TIMEOUT_MS,
  });
  const result = unwrapResult(rawResult);
  return result && typeof result.text === 'string' && result.text.trim()
    ? { available: true, text: result.text }
    : { available: false, text: '' };
}

async function chat(messages, interviewContext = '', responseLanguage = 'auto') {
  if (
    !Array.isArray(messages) ||
    messages.length < 1 ||
    messages.some(
      (message) =>
        !message ||
        !['user', 'assistant'].includes(message.role) ||
        typeof message.content !== 'string',
    ) ||
    typeof interviewContext !== 'string' ||
    !['auto', 'en', 'te'].includes(responseLanguage)
  ) {
    return { available: false, text: '' };
  }
  const rawResult = await request('/ai/chat', {
    body: { messages, interviewContext, responseLanguage },
    timeoutMs: CHAT_TIMEOUT_MS,
  });
  const result = unwrapResult(rawResult);
  return result && typeof result.text === 'string' && result.text.trim()
    ? { available: true, text: result.text }
    : { available: false, text: '' };
}

async function chatStream(messages, interviewContext = '', responseLanguage = 'auto') {
  if (
    !Array.isArray(messages) ||
    messages.length < 1 ||
    messages.some(
      (message) =>
        !message ||
        !['user', 'assistant'].includes(message.role) ||
        typeof message.content !== 'string',
    ) ||
    typeof interviewContext !== 'string' ||
    !['auto', 'en', 'te'].includes(responseLanguage)
  ) {
    return { available: false };
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), CHAT_TIMEOUT_MS);
  try {
    const response = await fetch(`${baseUrl()}/ai/chat/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages, interviewContext, responseLanguage }),
      signal: controller.signal,
    });
    if (!response.ok || !response.body) {
      clearTimeout(timeout);
      let bridgeError;
      try {
        bridgeError = (await response.json()).error;
      } catch {
        bridgeError = null;
      }
      return {
        available: false,
        error: bridgeError || {
          code: 'AI_UNAVAILABLE',
          message: 'The local AI model could not start a response.',
        },
      };
    }
    return {
      available: true,
      response,
      close() {
        clearTimeout(timeout);
        controller.abort();
      },
    };
  } catch {
    clearTimeout(timeout);
    return {
      available: false,
      error: {
        code: 'AI_BRIDGE_UNAVAILABLE',
        message: 'The local AI service is not reachable. Start the AI service and try again.',
      },
    };
  }
}

module.exports = { health, stt, tts, embed, generate, chat, chatStream };
