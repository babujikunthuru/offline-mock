const mongoose = require("mongoose");

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
  },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ["student", "admin"], default: "student" },
  ramTier: { type: String, enum: ["3GB", "4-6GB", "8GB+"], default: "3GB" },
}, { timestamps: true });

module.exports = mongoose.models.User || mongoose.model("User", userSchema);
