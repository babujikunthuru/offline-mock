const mongoose = require("mongoose");

const progressStatSchema = new mongoose.Schema({
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  topic: { type: String, required: true, trim: true },
  avgScore: { type: Number, default: 0, min: 0, max: 100 },
  attempts: { type: Number, default: 0, min: 0 },
  streakDays: { type: Number, default: 0, min: 0 },
  lastSeen: { type: Date, default: null },
}, { timestamps: true });

progressStatSchema.index({ studentId: 1, topic: 1 }, { unique: true });

module.exports = mongoose.models.ProgressStat || mongoose.model("ProgressStat", progressStatSchema);
