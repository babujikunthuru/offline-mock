require("dotenv").config();
const mongoose = require("mongoose");
const { connectDatabase, disconnectDatabase } = require("./db");
const bcrypt = require("bcryptjs");
const User = require("../models/User");
const SystemConfig = require("../models/SystemConfig");

const openers = [
  "Let us explore", "Can you explain", "Walk me through", "Tell me about",
  "Describe", "How would you approach", "Please explain", "Give me an example",
  "What happens when", "Why is", "Compare", "In your own words",
];
const reactions = [
  "That is helpful", "Good start", "Interesting point", "A clear direction",
  "That adds context", "You are on track", "That is an important detail",
  "A useful explanation", "Keep that idea in mind", "Consider the tradeoff",
  "That shows understanding", "Now refine it",
];
const transitions = [
  "Next", "Moving on", "Now consider", "Let us try", "Another angle",
  "Build on that", "For the next point", "Here is a related question",
  "Now examine", "Connect that to", "One more thing", "Finally",
];

async function seed() {
  await connectDatabase();
  if (mongoose.connection.readyState !== 1) {
    throw new Error("Cannot seed because MongoDB is unavailable.");
  }
  await SystemConfig.findOneAndUpdate(
    { key: "main" },
    {
      $set: {
        key: "main",
        contentWeight: 0.6,
        deliveryWeight: 0.4,
        aiPackMode: "base",
        phraseBanks: { openers, reactions, transitions },
        followUpMax: { default: 1, strict: 2 },
        silenceEndSec: 1.5,
      },
    },
    { upsert: true, setDefaultsOnInsert: true, new: true },
  );

  const email = (process.env.SEED_ADMIN_EMAIL || "admin@talkready.local").toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD || "ChangeMe123";
  const existing = await User.findOne({ email });
  if (!existing) {
    const passwordHash = await bcrypt.hash(password, 10);
    await User.create({ name: "Offline Ai Admin", email, passwordHash, role: "admin" });
    console.log(`Created seeded admin: ${email}`);
  } else if (existing.role !== "admin") {
    existing.role = "admin";
    await existing.save();
  }
  console.log("Seed complete: SystemConfig and admin are idempotent.");
  await disconnectDatabase();
}

if (require.main === module) {
  seed().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}

module.exports = { seed };
