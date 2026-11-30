const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const User = require("../models/User");
const NoteSet = require("../models/NoteSet");
const Chunk = require("../models/Chunk");
const Question = require("../models/Question");
const Session = require("../models/Session");
const Answer = require("../models/Answer");
const ProgressStat = require("../models/ProgressStat");
const SystemConfig = require("../models/SystemConfig");

test("all eight Mongoose models are registered", () => {
  assert.equal(mongoose.modelNames().length >= 8, true);
  assert.equal(typeof User.findOne, "function");
  assert.equal(typeof NoteSet.findOne, "function");
  assert.equal(typeof Chunk.findOne, "function");
  assert.equal(typeof Question.findOne, "function");
  assert.equal(typeof Session.findOne, "function");
  assert.equal(typeof Answer.findOne, "function");
  assert.equal(typeof ProgressStat.findOne, "function");
  assert.equal(typeof SystemConfig.findOne, "function");
});

test("progress stat compound index is unique", () => {
  const index = ProgressStat.schema.indexes().find(
    ([fields]) => fields.studentId === 1 && fields.topic === 1,
  );
  assert(index);
  assert.equal(index[1].unique, true);
});

test("session and answer enums enforce prompt contracts", () => {
  assert.deepEqual(
    Session.schema.path("style").enumValues,
    ["Friendly", "Standard", "Strict", "Rapidfire"],
  );
  assert.equal(Answer.schema.path("attemptNum").defaultValue, 1);
  assert.equal(Answer.schema.path("attemptNum").options.min, 1);
});

test("system config seed defaults satisfy weights and banks", () => {
  assert.equal(SystemConfig.schema.path("contentWeight").defaultValue, 0.6);
  assert.equal(SystemConfig.schema.path("deliveryWeight").defaultValue, 0.4);
  assert.equal(SystemConfig.schema.path("silenceEndSec").defaultValue, 1.5);
});
