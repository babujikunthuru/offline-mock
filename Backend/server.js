const express = require("express");
const cors = require("cors");
const aiBridge = require("./services/aiBridgeService");
const { semanticSimilarity } = require("./services/tfidfSimilarity");

const app = express();
app.use(cors({ origin: "http://localhost:5173" }));
app.use(express.json({ limit: "2mb" }));

app.get("/api/health", async (req, res) => {
  const bridge = await aiBridge.health();
  res.json({
    success: true,
    data: {
      status: "ok",
      mongo: true,
      aiBridge: bridge.available,
    },
  });
});

app.post("/api/notes/upload", async (req, res) => {
  const title = req.body.title || "Pasted Notes";
  const bridgeResult = await aiBridge.parseNotes({
    text: req.body.text,
    filename: req.body.filename,
    title,
  });
  const chunks = bridgeResult.available
    ? bridgeResult.data.chunks
    : [{
        topic: title,
        text: req.body.text || "",
        wordCount: String(req.body.text || "").split(/\s+/).filter(Boolean).length,
        keywords: [],
        hasDefinition: /is (a|an|the)|refers to|is defined as/i.test(req.body.text || ""),
        hasExample: /for example|e\.g\.|such as/i.test(req.body.text || ""),
        embedding: [],
      }];

  res.json({
    success: true,
    data: {
      noteSet: { title },
      topicCount: bridgeResult.available ? bridgeResult.data.topics.length : 1,
      questionCount: 0,
      bridgeAvailable: bridgeResult.available,
      chunks,
    },
  });
});

app.post("/api/test/similarity", async (req, res) => {
  const result = await semanticSimilarity(
    aiBridge,
    req.body.answer || "",
    req.body.chunkVector,
    req.body.chunkText || "",
  );
  res.json({ success: true, data: { similarity: result } });
});

app.post("/api/admin/model-pack", (req, res) => {
  res.json({
    success: false,
    error: {
      code: "NOT_IMPLEMENTED",
      message: "Multipart model-pack upload requires the full backend scaffold.",
    },
  });
});

app.listen(5000, "127.0.0.1", () => {
  console.log("TalkReady backend listening on http://127.0.0.1:5000");
});
