const mongoose = require("mongoose");

const questionTypes = [
  "definition", "explain_simply", "example", "why_purpose", "compare",
  "scenario", "fill_gap", "rapid_fire", "challenge", "interview_style",
  "star_behavioral", "dynamic_followup",
];

const questionSchema = new mongoose.Schema({
  noteSetId: { type: mongoose.Schema.Types.ObjectId, ref: "NoteSet", required: true, index: true },
  chunkId: { type: mongoose.Schema.Types.ObjectId, ref: "Chunk", required: true },
  type: { type: String, enum: questionTypes, required: true },
  text: { type: String, required: true, maxlength: 35 * 6, trim: true },
  expectedKeywords: [{ type: String, trim: true }],
  difficulty: { type: Number, enum: [1, 2, 3], required: true },
}, { timestamps: true });

module.exports = mongoose.models.Question || mongoose.model("Question", questionSchema);
