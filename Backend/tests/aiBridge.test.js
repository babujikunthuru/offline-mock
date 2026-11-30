const test = require("node:test");
const assert = require("node:assert/strict");
const aiBridge = require("../services/aiBridgeService");
const { cosineSimilarity, semanticSimilarity } = require("../services/tfidfSimilarity");

test("TF-IDF cosine fallback is deterministic", () => {
  const first = cosineSimilarity(
    "A thread is a lightweight unit of execution",
    "A thread executes inside a process",
  );
  const second = cosineSimilarity(
    "A thread is a lightweight unit of execution",
    "A thread executes inside a process",
  );
  assert.equal(first, second);
  assert(first >= 0 && first <= 1);
});

test("semantic similarity falls back when bridge is unavailable", async () => {
  const bridge = {
    similarity: async () => ({ available: false, code: "AI_BRIDGE_UNAVAILABLE" }),
  };
  const result = await semanticSimilarity(
    bridge,
    "A thread executes code",
    Array(384).fill(0),
    "A thread is a unit of execution",
  );
  assert(result >= 0 && result <= 1);
});

test("health never throws when bridge is stopped", async () => {
  const result = await aiBridge.health(true);
  assert.equal(typeof result.available, "boolean");
  assert(Object.prototype.hasOwnProperty.call(result, "available"));
});
