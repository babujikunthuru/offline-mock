'use strict';

const mongoose = require('mongoose');
const AssistantConversation = require('../models/AssistantConversation');
const geminiService = require('../services/geminiService');
const logger = require('../utils/logger');

const MAX_AUDIO_CHUNK_BYTES = 16 * 1024;
const MAX_AUDIO_CHUNKS_PER_SECOND = 30;
const activeByStudent = new Map();

function userId(user) {
  return String(user && user._id);
}

function isObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function appendTranscript(previous, next) {
  if (!next) return previous;
  const text = String(next).trim();
  if (!text) return previous;
  if (!previous) return text;
  if (text === previous || previous.endsWith(text)) return previous;
  if (text.startsWith(previous)) return text;
  const previousWords = previous.split(/\s+/);
  const nextWords = text.split(/\s+/);
  for (let overlap = Math.min(previousWords.length, nextWords.length); overlap > 0; overlap -= 1) {
    if (previousWords.slice(-overlap).join(' ').toLowerCase() === nextWords.slice(0, overlap).join(' ').toLowerCase()) {
      return `${previous} ${nextWords.slice(overlap).join(' ')}`.trim();
    }
  }
  return `${previous} ${text}`.replace(/\s+/g, ' ').trim();
}

function pcmBuffer(payload) {
  if (Buffer.isBuffer(payload)) return payload;
  if (payload instanceof ArrayBuffer) return Buffer.from(payload);
  if (ArrayBuffer.isView(payload)) return Buffer.from(payload.buffer, payload.byteOffset, payload.byteLength);
  throw Object.assign(new Error('Audio chunks must use binary PCM data.'), { code: 'INVALID_AUDIO' });
}

function emitState(context, state) {
  if (!context.stopped && context.socket.connected) {
    context.socket.emit('assistant:voice:state', { state });
  }
}

async function persistTurn(context) {
  const userText = context.userTranscript.trim();
  const assistantText = context.assistantTranscript.trim();
  context.userTranscript = '';
  context.assistantTranscript = '';
  if (!userText && !assistantText) return;

  context.saveChain = context.saveChain.then(async () => {
    if (userText) context.conversation.messages.push({ role: 'user', content: userText });
    if (assistantText) context.conversation.messages.push({ role: 'assistant', content: assistantText });
    context.conversation.messages = context.conversation.messages.slice(-100);
    if (context.conversation.messages.length <= 2 && userText) {
      context.conversation.title = userText.slice(0, 77).trim() || 'New chat';
      if (userText.length > 77) context.conversation.title += '...';
    }
    await context.conversation.save();
    if (!context.stopped && context.socket.connected) {
      context.socket.emit('assistant:voice:turn', {
        userText,
        assistantText,
        title: context.conversation.title,
        updatedAt: context.conversation.updatedAt,
      });
    }
  }).catch((error) => {
    logger.error(`Failed to save assistant voice conversation (${error.name || 'Error'}).`);
    if (!context.stopped && context.socket.connected) {
      context.socket.emit('assistant:voice:error', {
        code: 'SAVE_FAILED',
        message: 'The voice turn could not be saved. Stop and reconnect before continuing.',
      });
    }
  });
  await context.saveChain;
}

function cleanup(context, { close = true } = {}) {
  if (!context || context.stopped) return;
  context.stopped = true;
  if (context.audioWindowTimer) clearTimeout(context.audioWindowTimer);
  context.audioTimes.length = 0;
  if (context.session && close) {
    try { context.session.close(); } catch { /* best-effort close */ }
  }
  activeByStudent.delete(context.studentId);
  if (context.socket.data.assistantVoice === context) delete context.socket.data.assistantVoice;
}

function voiceError(error) {
  const code = error && error.code === 'GEMINI_NOT_CONFIGURED' ? error.code : 'LIVE_API_UNAVAILABLE';
  return {
    code,
    message: code === 'GEMINI_NOT_CONFIGURED'
      ? 'Gemini is not configured on the backend. Set GEMINI_API_KEY to start voice chat.'
      : 'Gemini Live could not start. You can use the text chat or try the browser voice fallback.',
  };
}

function registerAssistantVoiceSocket(io, service = geminiService) {
  io.on('connection', (socket) => {
    let startInFlight = false;
    socket.on('assistant:voice:start', async (payload, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      if (startInFlight || socket.data.assistantVoice) {
        reply({ ok: false, error: { code: 'VOICE_SESSION_ACTIVE', message: 'A voice session is already active.' } });
        return;
      }
      if (!isObject(payload) || !mongoose.Types.ObjectId.isValid(payload.conversationId)
        || !['auto', 'en', 'te'].includes(payload.responseLanguage || 'auto')) {
        reply({ ok: false, error: { code: 'VALIDATION_ERROR', message: 'A valid conversation and language are required.' } });
        return;
      }
      const studentId = userId(socket.data.user);
      if (!studentId || activeByStudent.has(studentId)) {
        reply({ ok: false, error: { code: 'VOICE_SESSION_ACTIVE', message: 'This account already has an active voice session.' } });
        return;
      }
      startInFlight = true;
      const context = {
        socket,
        studentId,
        stopped: false,
        session: null,
        conversation: null,
        userTranscript: '',
        assistantTranscript: '',
        audioTimes: [],
        saveChain: Promise.resolve(),
      };
      activeByStudent.set(studentId, context);
      socket.data.assistantVoice = context;
      try {
        const conversation = await AssistantConversation.findOne({
          _id: payload.conversationId,
          userId: socket.data.user._id,
        });
        if (!conversation) {
          cleanup(context, { close: false });
          reply({ ok: false, error: { code: 'CONVERSATION_NOT_FOUND', message: 'Conversation not found.' } });
          return;
        }
        context.conversation = conversation;
        context.session = await service.connectLive({
          history: conversation.messages.map(({ role, content }) => ({ role, content })),
          responseLanguage: payload.responseLanguage || 'auto',
          callbacks: {
            onmessage(message) {
              if (context.stopped || !message) return;
              const content = message.serverContent;
              if (!content) return;
              if (content.inputTranscription?.text) {
                context.userTranscript = appendTranscript(context.userTranscript, content.inputTranscription.text);
                socket.emit('assistant:voice:transcript', { role: 'user', text: context.userTranscript, final: false });
              }
              if (content.outputTranscription?.text) {
                context.assistantTranscript = appendTranscript(context.assistantTranscript, content.outputTranscription.text);
                socket.emit('assistant:voice:transcript', { role: 'assistant', text: context.assistantTranscript, final: false });
              }
              for (const part of content.modelTurn?.parts || []) {
                const audio = part.inlineData?.data;
                if (typeof audio === 'string' && audio.length) {
                  socket.emit('assistant:voice:audio', Buffer.from(audio, 'base64'));
                }
              }
              if (content.interrupted) emitState(context, 'INTERRUPTED');
              else if (content.modelTurn?.parts?.some((part) => part.inlineData?.data)) emitState(context, 'AI_SPEAKING');
              if (content.turnComplete) {
                void persistTurn(context).then(() => emitState(context, 'LISTENING'));
              }
            },
            onerror(error) {
              logger.warn(`Gemini Live session error (${error && error.name || 'Error'}).`);
              if (!context.stopped) {
                socket.emit('assistant:voice:error', {
                  code: 'LIVE_SESSION_ERROR',
                  message: 'The live voice connection was interrupted. Reconnect to continue.',
                });
                void persistTurn(context).finally(() => cleanup(context));
              }
            },
            onclose() {
              if (!context.stopped) {
                emitState(context, 'DISCONNECTED');
                void persistTurn(context).finally(() => cleanup(context, { close: false }));
              }
            },
          },
        });
        if (context.stopped) {
          context.session.close();
          return;
        }
        reply({ ok: true, model: service.liveModel ? service.liveModel() : undefined });
        emitState(context, 'LISTENING');
      } catch (error) {
        cleanup(context, { close: false });
        reply({ ok: false, error: voiceError(error) });
      } finally {
        startInFlight = false;
      }
    });

    socket.on('assistant:voice:audio', (payload) => {
      const context = socket.data.assistantVoice;
      if (!context || context.stopped) return;
      try {
        const audio = pcmBuffer(payload);
        if (!audio.length || audio.length > MAX_AUDIO_CHUNK_BYTES) throw Object.assign(new Error('Invalid PCM chunk size.'), { code: 'INVALID_AUDIO' });
        const now = Date.now();
        context.audioTimes = context.audioTimes.filter((time) => now - time < 1000);
        if (context.audioTimes.length >= MAX_AUDIO_CHUNKS_PER_SECOND) throw Object.assign(new Error('Audio stream rate limit exceeded.'), { code: 'RATE_LIMIT' });
        context.audioTimes.push(now);
        context.session.sendRealtimeInput({ audio: { data: audio.toString('base64'), mimeType: 'audio/pcm;rate=16000' } });
      } catch (error) {
        socket.emit('assistant:voice:error', {
          code: error.code || 'INVALID_AUDIO',
          message: error.code === 'RATE_LIMIT' ? 'Audio is arriving too quickly.' : 'The microphone audio format is not valid.',
        });
      }
    });

    socket.on('assistant:voice:mute', (muted) => {
      const context = socket.data.assistantVoice;
      if (!context || context.stopped || typeof muted !== 'boolean') return;
      if (muted) context.session.sendRealtimeInput({ audioStreamEnd: true });
    });

    socket.on('assistant:voice:stop', async (ack) => {
      const context = socket.data.assistantVoice;
      if (context) {
        await persistTurn(context);
        cleanup(context);
      }
      if (typeof ack === 'function') ack({ ok: true });
    });

    socket.on('disconnect', () => {
      const context = socket.data.assistantVoice;
      if (context) {
        void persistTurn(context).finally(() => cleanup(context));
      }
    });
  });
}

module.exports = { appendTranscript, cleanup, registerAssistantVoiceSocket };
