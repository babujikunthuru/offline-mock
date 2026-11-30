const mongoose = require("mongoose");

const systemConfigSchema = new mongoose.Schema({
  key: { type: String, default: "main", required: true, unique: true },
  contentWeight: { type: Number, default: 0.6, min: 0, max: 1 },
  deliveryWeight: { type: Number, default: 0.4, min: 0, max: 1 },
  aiPackMode: { type: String, enum: ["base", "mid", "high"], default: "base" },
  phraseBanks: {
    openers: [{ type: String }],
    reactions: [{ type: String }],
    transitions: [{ type: String }],
  },
  followUpMax: {
    default: { type: Number, default: 1, min: 0 },
    strict: { type: Number, default: 2, min: 0 },
  },
  silenceEndSec: { type: Number, default: 1.5, min: 1.5, max: 2 },
  modelPack: {
    name: { type: String, default: "" },
    sha256: { type: String, default: "" },
    importedAt: { type: Date, default: null },
  },
}, { timestamps: true });

module.exports = mongoose.models.SystemConfig || mongoose.model("SystemConfig", systemConfigSchema);
