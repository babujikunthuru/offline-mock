const express = require("express");
const fs = require("node:fs");

const app = express();
app.use(express.json({ limit: "10mb" }));

function envelope(data) {
  return { success: true, data };
}

function failure(code, message, status = 400) {
  return (req, res) => res.status(status).json({
    success: false,
    error: { code, message },
  });
}

app.get("/ai/health", (req, res) => {
  res.json(envelope({
    status: "ok",
    tier: "base",
    requestedTier: "base",
    activeTier: "base",
    models: { stt: false, vad: false, tts: false, embeddings: false, llm: false, whisper: false },
    version: "mock-1",
  }));
});

app.post("/ai/parse-notes", (req, res) => {
  const text = String(req.body.text || "");
  const chunkText = text.trim() || "A thread is a lightweight unit of execution.";
  res.json(envelope({
    topics: ["General"],
    chunks: [{
      topic: "General",
      text: chunkText,
      wordCount: chunkText.split(/\s+/).filter(Boolean).length,
      keywords: ["thread", "execution"],
      hasDefinition: /is (a|an|the)/i.test(chunkText),
      hasExample: /for example|e\.g\./i.test(chunkText),
      definitions: [],
      embedding: Array(384).fill(0),
    }],
  }));
});

app.post("/ai/transcribe", (req, res) => {
  const words = [
    { w: "A", start: 0, end: 0.2, conf: 0.8 },
    { w: "thread", start: 0.2, end: 0.6, conf: 0.8 },
  ];
  res.json(envelope({
    text: "A thread",
    words,
    corrected: [{ from: "sequel", to: "SQL" }],
    speechDetected: true,
    endOfSpeech: Boolean(req.body.final),
  }));
});

function tinyWav() {
  const sampleRate = 8000;
  const seconds = 0.02;
  const samples = Buffer.alloc(Math.floor(sampleRate * seconds) * 2);
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + samples.length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(samples.length, 40);
  return Buffer.concat([header, samples]);
}

app.post("/ai/synthesize", (req, res) => {
  const wav = tinyWav();
  res.json(envelope({
    audioBase64: wav.toString("base64"),
    sampleRate: 8000,
    durationSec: 0.02,
  }));
});

app.post("/ai/similarity", (req, res) => {
  res.json(envelope({ similarity: 0.75 }));
});

app.post("/ai/llm-assist", (req, res) => {
  res.json(envelope({
    text: req.body.mode === "followup"
      ? "How does a thread share process resources?"
      : null,
    llm: true,
  }));
});

app.post("/ai/import-pack", (req, res) => {
  res.json(envelope({
    installed: true,
    packType: req.body.packType,
    files: [],
    sha256: req.body.sha256,
  }));
});

app.post("/ai/tier", (req, res) => {
  res.json(envelope({
    tier: req.body.tier,
    models: { stt: false, vad: false, tts: false, embeddings: false, llm: false, whisper: false },
  }));
});

app.listen(8000, "127.0.0.1", () => {
  console.log("TalkReady mock AI bridge listening on http://127.0.0.1:8000");
});
