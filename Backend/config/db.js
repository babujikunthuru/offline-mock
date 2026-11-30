const mongoose = require("mongoose");

async function connectDatabase(attempt = 1, maxAttempts = 5) {
  const uri = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/talkready";
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 3000 });
    console.log("MongoDB connected.");
    return true;
  } catch (error) {
    console.error(
      `MongoDB connection attempt ${attempt}/${maxAttempts} failed: ${error.message}`,
    );
    if (attempt >= maxAttempts) {
      console.error("MongoDB is unavailable. The backend will continue with degraded database features.");
      return false;
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
    return connectDatabase(attempt + 1, maxAttempts);
  }
}

async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

module.exports = { connectDatabase, disconnectDatabase };
