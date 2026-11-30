const AI_BRIDGE_URL = (process.env.AI_BRIDGE_URL || "http://127.0.0.1:8000").replace(/\/$/, "");

const TIMEOUTS = {
  health: 1000,
  similarity: 3000,
  transcribe: 8000,
  synthesize: 6000,
  parseNotes: 30000,
  llmAssist: 20000,
};

let healthCache = null;
let healthCacheAt = 0;

function unavailable(code = "AI_BRIDGE_UNAVAILABLE", message = "The local AI bridge is unavailable.") {
  return { available: false, code, message };
}

async function request(path, options = {}) {
  const timeout = options.timeout || 10000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(`${AI_BRIDGE_URL}${path}`, {
      method: options.method || "GET",
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {}),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: controller.signal,
    });
    const payload = await response.json();
    if (!response.ok || payload.success === false) {
      return {
        available: false,
        code: payload.error?.code || `HTTP_${response.status}`,
        message: payload.error?.message || "The AI bridge rejected the request.",
      };
    }
    return { available: true, data: payload.data };
  } catch (error) {
    return unavailable(
      error.name === "AbortError" ? "AI_BRIDGE_TIMEOUT" : "AI_BRIDGE_UNAVAILABLE",
      error.name === "AbortError"
        ? "The AI bridge request timed out."
        : "The local AI bridge is unavailable.",
    );
  } finally {
    clearTimeout(timer);
  }
}

async function health(force = false) {
  const now = Date.now();
  if (!force && healthCache && now - healthCacheAt < 5000) {
    return healthCache;
  }
  const result = await request("/ai/health", { timeout: TIMEOUTS.health });
  healthCache = result;
  healthCacheAt = now;
  return result;
}

async function parseNotes(input) {
  return request("/ai/parse-notes", {
    method: "POST",
    body: input,
    timeout: TIMEOUTS.parseNotes,
  });
}

async function transcribe(input) {
  return request("/ai/transcribe", {
    method: "POST",
    body: input,
    timeout: TIMEOUTS.transcribe,
  });
}

async function synthesize(input) {
  return request("/ai/synthesize", {
    method: "POST",
    body: input,
    timeout: TIMEOUTS.synthesize,
  });
}

async function similarity(answer, chunkVector) {
  return request("/ai/similarity", {
    method: "POST",
    body: { answer, chunkVector },
    timeout: TIMEOUTS.similarity,
  });
}

async function llmAssist(input) {
  return request("/ai/llm-assist", {
    method: "POST",
    body: input,
    timeout: TIMEOUTS.llmAssist,
  });
}

async function importPack(input) {
  return request("/ai/import-pack", {
    method: "POST",
    body: input,
    timeout: 30000,
  });
}

async function setTier(tier) {
  return request("/ai/tier", {
    method: "POST",
    body: { tier },
    timeout: 3000,
  });
}

module.exports = {
  health,
  parseNotes,
  transcribe,
  synthesize,
  similarity,
  llmAssist,
  importPack,
  setTier,
};
