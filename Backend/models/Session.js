const mongoose = require("mongoose");

const sessionSchema = new mongoose.Schema({
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  noteSetId: { type: mongoose.Schema.Types.ObjectId, ref: "NoteSet", required: true },
  style: { type: String, enum: ["Friendly", "Standard", "Strict", "Rapidfire"], required: true },
  mode: { type: String, enum: ["voice", "text"], required: true },
  questionIds: [{ type: mongoose.Schema.Types.ObjectId, ref: "Question" }],
  totalScore: { type: Number, default: 0, min: 0, max: 100 },
  status: { type: String, enum: ["active", "paused", "completed", "aborted"], default: "active" },
  startedAt: { type: Date, default: Date.now },
  endedAt: { type: Date, default: null },
  timeLimitSec: { type: Number, default: 900, min: 1 },
}, { timestamps: true });

module.exports = mongoose.models.Session || mongoose.model("Session", sessionSchema);
