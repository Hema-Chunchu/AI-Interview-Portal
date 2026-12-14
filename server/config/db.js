const mongoose = require("mongoose");

mongoose.set("strictQuery", true);

const connectDB = async () => {
  const mongoUri = process.env.MONGO_URI;
  if (!mongoUri) {
    console.warn("[database] MONGO_URI is not configured. Database-backed endpoints will return 503.");
    return false;
  }
  try {
    await mongoose.connect(mongoUri, {
      serverSelectionTimeoutMS: 10000,
      maxPoolSize: 10,
      minPoolSize: 1
    });
    console.log("[database] MongoDB connected.");
    return true;
  } catch (error) {
    console.error("[database] MongoDB connection failed:", error.message);
    return false;
  }
};

mongoose.connection.on("disconnected", () => console.warn("[database] MongoDB disconnected."));
mongoose.connection.on("error", (error) => console.error("[database] MongoDB error:", error.message));

module.exports = connectDB;
