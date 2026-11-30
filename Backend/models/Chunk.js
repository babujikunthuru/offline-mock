const mongoose = require("mongoose");

const chunkSchema = new mongoose.Schema({
  noteSetId: { type: mongoose.Schema.Types.ObjectId, ref: "NoteSet", required: true, index: true },
  topic: { type: String, required: true, trim: true },
  text: { type: String, required: true, minlength: 1 },
  keywords: [{ type: String, trim: true }],
  hasDefinition: { type: Boolean, default: false },
  hasExample: { type: Boolean, default: false },
  embedding: [{ type: Number }],
}, { timestamps: true });

module.exports = mongoose.models.Chunk || mongoose.model("Chunk", chunkSchema);
