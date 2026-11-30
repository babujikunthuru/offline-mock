require("dotenv").config();

const http = require("node:http");
const express = require("express");
const cors = require("cors");
const { Server } = require("socket.io");
const mongoose = require("mongoose");

const aiBridge = require("./services/aiBridgeService");
const { connectDatabase, disconnectDatabase } = require("./config/db");
const { ok, fail } = require("./utils/apiResponse");
const errorHandler = require("./middleware/errorHandler");

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: process.env.CLIENT_ORIGIN || "http://localhost:5173",
    methods: ["GET", "POST"],
  },
});

app.use(cors({
  origin: process.env.CLIENT_ORIGIN || "http://localhost:5173",
}));
app.use(express.json({ limit: "2mb" }));

app.get("/api/health", async (_req, res) => {
  const bridge = await aiBridge.health();
  ok(res, {
    status: "ok",
    mongo: mongoose.connection.readyState === 1,
    aiBridge: bridge.available,
  });
});

app.use((req, res) => {
  fail(res, "NOT_FOUND", `Route not found: ${req.method} ${req.originalUrl}`, 404);
});

app.use(errorHandler);

async function start() {
  await connectDatabase();
  const port = Number(process.env.PORT || 5000);
  server.listen(port, "127.0.0.1", () => {
    console.log(`TalkReady backend listening on http://127.0.0.1:${port}`);
  });
}

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`Received ${signal}; shutting down gracefully.`);
  await new Promise((resolve) => io.close(resolve));
  await new Promise((resolve) => server.close(resolve));
  await disconnectDatabase();
  process.exit(0);
}

process.once("SIGINT", () => shutdown("SIGINT"));
process.once("SIGTERM", () => shutdown("SIGTERM"));

if (require.main === module) {
  start().catch((error) => {
    console.error("Backend failed to start:", error.message);
    process.exit(1);
  });
}

module.exports = { app, server, io, start, shutdown };
