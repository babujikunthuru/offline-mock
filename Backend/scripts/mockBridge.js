'use strict';

const http = require('node:http');

const MOCK_TRANSCRIPT = 'This is a mock bridge response for local testing.';

function readJson(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    request.on('data', (chunk) => {
      size += chunk.length;
      if (size > 5 * 1024 * 1024) {
        reject(new Error('Request body is too large.'));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
      } catch {
        reject(new Error('Request body must be valid JSON.'));
      }
    });
    request.on('error', reject);
  });
}

function silentWav() {
  const sampleRate = 16000;
  const data = Buffer.alloc(sampleRate / 4 * 2);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

function sendJson(response, statusCode, data) {
  response.writeHead(statusCode, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify(data));
}

function mockChatAnswer(messages, responseLanguage) {
  const latest = [...messages].reverse().find((message) => message.role === 'user');
  const question = latest ? latest.content.trim() : '';
  const wantsTelugu = responseLanguage === 'te'
    || (responseLanguage === 'auto' && /[\u0c00-\u0c7f]/.test(question));
  if (!question) {
    return wantsTelugu
      ? 'దయచేసి మీ ప్రశ్నను రాయండి.'
      : 'Please ask me a question.';
  }
  if (wantsTelugu) {
    return `మీ ప్రశ్న: "${question}"\n\nఇది డెవలపర్ మాక్ AI ప్రతిస్పందన. ప్రాజెక్టులో స్థిరమైన సమాధానం కోసం లోకల్ లాంగ్వేజ్ మోడల్‌ని standard లేదా high tierలో ఇన్‌స్టాల్ చేసి AI serviceను ప్రారంభించండి.`;
  }
  return `You asked: "${question}"\n\nThis is a working mock-AI response for local development. For generated answers, install a GGUF language model and run the AI service in standard or high tier.`;
}

function createMockBridge() {
  return http.createServer(async (request, response) => {
    if (request.method === 'GET' && request.url === '/ai/health') {
      sendJson(response, 200, {
        success: true,
        data: { status: 'ok', tier: 'base', models: {}, version: 'mock' },
      });
      return;
    }
    if (request.method !== 'POST') {
      sendJson(response, 404, { error: 'Not found' });
      return;
    }

    try {
      const body = await readJson(request);
      if (request.url === '/ai/transcribe') {
        sendJson(response, 200, {
          success: true,
          data: {
            text: MOCK_TRANSCRIPT,
            words: MOCK_TRANSCRIPT.split(' ').map((word, index) => ({
              w: word,
              start: index * 0.25,
              end: index * 0.25 + 0.18,
              conf: 0.95,
            })),
            corrected: [],
            speechDetected: true,
            endOfSpeech: true,
          },
        });
        return;
      }
      if (request.url === '/ai/synthesize') {
        sendJson(response, 200, {
          success: true,
          data: {
            audioBase64: silentWav().toString('base64'),
            sampleRate: 16000,
            durationSec: 0.25,
          },
        });
        return;
      }
      if (request.url === '/ai/parse-notes') {
        const texts = Array.isArray(body.texts) ? body.texts : [];
        const text = typeof body.text === 'string' ? body.text : 'Text';
        sendJson(response, 200, {
          success: true,
          data: {
            topics: ['Mock'],
            chunks: [{
              topic: 'Mock',
              text,
              wordCount: text.split(/\s+/).filter(Boolean).length,
              keywords: [],
              hasDefinition: false,
              hasExample: false,
              definitions: [],
              embedding: Array.from({ length: 384 }, () => Math.random() * 2 - 1),
            }],
          },
        });
        return;
      }
      if (request.url === '/ai/llm-assist') {
        sendJson(response, 200, {
          success: true,
          data: { text: 'This is a generated mock answer.', llm: true },
        });
        return;
      }
      if (request.url === '/ai/chat') {
        const answer = mockChatAnswer(
          Array.isArray(body.messages) ? body.messages : [],
          body.responseLanguage || 'auto',
        );
        sendJson(response, 200, {
          success: true,
          data: { text: answer, llm: true },
        });
        return;
      }
      if (request.url === '/ai/chat/stream') {
        const answer = mockChatAnswer(
          Array.isArray(body.messages) ? body.messages : [],
          body.responseLanguage || 'auto',
        );
        response.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache',
          'X-Accel-Buffering': 'no',
        });
        const words = answer.match(/\S+\s*/g) || [answer];
        let index = 0;
        const timer = setInterval(() => {
          if (index >= words.length) {
            clearInterval(timer);
            response.write('event: done\ndata: {}\n\n');
            response.end();
            return;
          }
          response.write(`event: delta\ndata: ${JSON.stringify({ delta: words[index] })}\n\n`);
          index += 1;
        }, 25);
        request.on('aborted', () => clearInterval(timer));
        return;
      }
      sendJson(response, 404, { error: 'Not found' });
    } catch (error) {
      if (!response.destroyed) {
        sendJson(response, 400, { error: error.message });
      }
    }
  });
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 8000;
  createMockBridge().listen(port, '127.0.0.1', () => {
    console.log(`Mock AI bridge listening on port ${port}`);
  });
}

module.exports = { createMockBridge };
