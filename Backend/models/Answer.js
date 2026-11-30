const mongoose = require("mongoose");

const answerSchema = new mongoose.Schema({
  sessionId: { type: mongoose.Schema.Types.ObjectId, ref: "Session", required: true },
  questionId: { type: mongoose.Schema.Types.ObjectId, ref: "Question", required: true },
  attemptNum: { type: Number, default: 1, min: 1 },
  transcript: { type: String, default: "" },
  wpm: { type: Number, default: 0, min: 0 },
  fillerCount: { type: Number, default: 0, min: 0 },
  fillerMap: { type: mongoose.Schema.Types.Mixed, default: {} },
  longPauseCount: { type: Number, default: 0, min: 0 },
  avgConfidence: { type: Number, default: 0, min: 0, max: 1 },
  durationSec: { type: Number, default: 0, min: 0 },
  contentScore: { type: Number, default: 0, min: 0, max: 1 },
  deliveryScore: { type: Number, default: 0, min: 0, max: 1 },
  finalScore: { type: Number, default: 0, min: 0, max: 100 },
  coaching: { type: mongoose.Schema.Types.Mixed, default: {} },
  sayItBetter: { type: String, default: "" },
}, { timestamps: true });

answerSchema.index({ sessionId: 1, questionId: 1, attemptNum: 1 });

module.exports = mongoose.models.Answer || mongoose.model("Answer", answerSchema);
