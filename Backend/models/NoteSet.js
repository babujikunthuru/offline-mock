const mongoose = require("mongoose");

const noteSetSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 200 },
  source: { type: String, enum: ["prebuilt", "user"], required: true },
  ownerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  level: { type: String, trim: true },
  language: { type: String, trim: true, default: "en" },
  topicCount: { type: Number, default: 0, min: 0 },
  questionCount: { type: Number, default: 0, min: 0 },
}, { timestamps: true });

noteSetSchema.index({ ownerId: 1 });

module.exports = mongoose.models.NoteSet || mongoose.model("NoteSet", noteSetSchema);
