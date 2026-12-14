const fs = require("fs");
const path = require("path");
const dotenv = require("dotenv");

const serverEnvPath = path.resolve(__dirname, ".env");
const rootEnvPath = path.resolve(__dirname, "..", ".env");
dotenv.config({ path: fs.existsSync(serverEnvPath) ? serverEnvPath : rootEnvPath });

const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");

const connectDB = require("./config/db");
const authRoutes = require("./routes/authRoutes");
const userRoutes = require("./routes/userRoutes");
const authMiddleware = require("./middleware/authMiddleware");
const Session = require("./models/Session");
const Question = require("./models/Question");
const { interviewQuestions, getRandomQuestions } = require("./data/interviewQuestions");
const { evaluateAnswer, generateSessionSummary } = require("./services/aiService");


const app = express();
app.disable("x-powered-by");

const allowedOrigins = (process.env.CLIENT_ORIGIN || "http://localhost:5173,http://localhost:4173")
  .split(",").map((origin) => origin.trim()).filter(Boolean);

app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Permissions-Policy", "camera=(), geolocation=(), microphone=(self)");
  next();
});
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    return callback(new Error("Origin is not allowed by CORS"));
  },
  methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  credentials: false
}));
app.use(express.json({ limit: "32kb" }));
app.use((req, _res, next) => { req.body = req.body || {}; next(); });

// Small process-local limiter for authentication endpoints. Use a shared store at scale.
const authAttempts = new Map();
app.use("/api/auth", (req, res, next) => {
  if (!["POST"].includes(req.method)) return next();
  const key = req.ip || req.socket.remoteAddress || "unknown";
  const now = Date.now();
  if (authAttempts.size > 5000) {
    for (const [ip, attempt] of authAttempts.entries()) {
      if (now - attempt.startedAt > 15 * 60 * 1000) authAttempts.delete(ip);
    }
  }
  const current = authAttempts.get(key);
  if (!current || now - current.startedAt > 15 * 60 * 1000) {
    authAttempts.set(key, { startedAt: now, count: 1 });
    return next();
  }
  current.count += 1;
  if (current.count > 20) {
    res.setHeader("Retry-After", "900");
    return res.status(429).json({ message: "Too many authentication attempts. Please try again later." });
  }
  return next();
});

app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.get("/", (_req, res) => res.json({ service: "AI Interview Portal API", status: "ok" }));
app.get("/api/health", (_req, res) => res.status(200).json({
  status: "ok",
  database: mongoose.connection.readyState === 1 ? "connected" : "disconnected"
}));

const requireDatabase = (req, res, next) => {
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({ message: "Database is unavailable. Please try again shortly." });
  }
  return next();
};
const isValidId = (value) => mongoose.Types.ObjectId.isValid(value);

app.get("/api/interviews", authMiddleware, (_req, res) => {
  res.json(interviewQuestions.map((track) => ({
    role: track.role,
    difficulty: track.difficulty,
    questionCount: track.questionCount || 4
  })));
});

app.post("/api/sessions", authMiddleware, requireDatabase, async (req, res, next) => {
  try {
    const role = typeof req.body.role === "string" ? req.body.role.trim() : "";
    const questionCount = Number(req.body.questionCount || 4);
    const timeLimitMin = Number(req.body.timeLimitMin || 30);
    if (!role || role.length > 80) return res.status(400).json({ message: "Please select a valid interview role." });
    if (![3, 4, 6].includes(questionCount)) return res.status(400).json({ message: "Question count must be 3, 4, or 6." });
    if (![15, 30, 45].includes(timeLimitMin)) return res.status(400).json({ message: "Time limit must be 15, 30, or 45 minutes." });

    const selected = getRandomQuestions(role, questionCount);
    if (!Array.isArray(selected) || selected.length !== questionCount) {
      return res.status(503).json({ message: "Questions are not available for this interview role yet." });
    }

    const session = await Session.create({
      userId: req.userId,
      role,
      timeLimitMin,
      score: 0,
      summary: "Session started.",
      status: "in-progress"
    });
    try {
      const questions = await Question.insertMany(selected.map((text, index) => ({
        sessionId: session._id,
        order: index,
        text,
        transcript: "",
        feedback: "",
        score: 0
      })));
      return res.status(201).json({
        sessionId: session._id.toString(),
        questions: questions.map((q) => ({
          _id: q._id.toString(), sessionId: session._id.toString(), text: q.text,
          transcript: "", feedback: "", score: 0, recordingUrl: ""
        }))
      });
    } catch (error) {
      await Session.findOneAndDelete({ _id: session._id, userId: req.userId });
      throw error;
    }
  } catch (error) { return next(error); }
});

app.get("/api/session/:id", authMiddleware, requireDatabase, async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ message: "Invalid session ID." });
    const session = await Session.findOne({ _id: req.params.id, userId: req.userId }).lean();
    if (!session) return res.status(404).json({ message: "Interview session not found." });
    const questions = await Question.find({ sessionId: session._id }).sort({ order: 1, _id: 1 }).lean();
    return res.json({
      session: { ...session, _id: session._id.toString() },
      questions: questions.map((q) => ({
        _id: q._id.toString(), sessionId: session._id.toString(), text: q.text,
        transcript: q.transcript || "", feedback: q.feedback || "", score: q.score || 0,
        recordingUrl: q.recordingUrl || ""
      }))
    });
  } catch (error) { return next(error); }
});

app.post("/api/answers", authMiddleware, requireDatabase, async (req, res, next) => {
  try {
    const { questionId, transcript } = req.body;
    if (!isValidId(questionId) || typeof transcript !== "string" || transcript.length > 12000) {
      return res.status(400).json({ message: "A valid question ID and answer (up to 12,000 characters) are required." });
    }
    const question = await Question.findById(questionId).select("sessionId");
    if (!question) return res.status(404).json({ message: "Question not found." });
    const session = await Session.findOne({ _id: question.sessionId, userId: req.userId }).select("_id");
    if (!session) return res.status(404).json({ message: "Question not found for this account." });
    await Question.updateOne({ _id: questionId, sessionId: session._id }, { $set: { transcript: transcript.trim() } });
    return res.json({ success: true, message: "Answer saved." });
  } catch (error) { return next(error); }
});

app.post("/api/finish", authMiddleware, requireDatabase, async (req, res, next) => {
  try {
    const { sessionId, answers } = req.body;
    if (!isValidId(sessionId)) return res.status(400).json({ message: "Invalid session ID." });
    const session = await Session.findOne({ _id: sessionId, userId: req.userId });
    if (!session) return res.status(404).json({ message: "Interview session not found." });
    if (session.status === "completed") {
      return res.json({ success: true, sessionId, score: session.score, message: "Interview was already evaluated." });
    }
    const questions = await Question.find({ sessionId: session._id }).sort({ order: 1, _id: 1 });
    if (!questions.length) return res.status(409).json({ message: "This session has no questions to evaluate." });
    if (answers !== undefined && !Array.isArray(answers)) return res.status(400).json({ message: "Answers must be an array." });

    const submitted = new Map((answers || []).filter((a) => a && isValidId(a.questionId) && typeof a.transcript === "string")
      .map((a) => [String(a.questionId), a.transcript.slice(0, 12000).trim()]));
    for (const question of questions) {
      if (submitted.has(question._id.toString())) question.transcript = submitted.get(question._id.toString());
      const result = await evaluateAnswer(question.text, question.transcript || "");
      question.score = Number.isFinite(result.score) ? Math.max(0, Math.min(100, Math.round(result.score))) : 0;
      question.feedback = String(result.feedback || "No feedback was generated.").slice(0, 2000);
      await question.save();
    }
    const score = Math.round(questions.reduce((sum, q) => sum + q.score, 0) / questions.length);
    const summary = await generateSessionSummary(session.role, score, questions);
    session.score = score;
    session.summary = String(summary || "Interview evaluation completed.").slice(0, 4000);
    session.status = "completed";
    await session.save();
    return res.json({ success: true, sessionId, score, summary: session.summary });
  } catch (error) { return next(error); }
});

app.get("/api/history", authMiddleware, requireDatabase, async (req, res, next) => {
  try {
    const sessions = await Session.find({ userId: req.userId }).sort({ createdAt: -1 }).limit(100).lean();
    const history = await Promise.all(sessions.map(async (session) => ({
      _id: session._id.toString(),
      userId: session.userId.toString(),
      role: session.role,
      score: session.score || 0,
      status: session.status === "completed" ? "Completed" : "In Progress",
      summary: session.summary,
      questionsCount: await Question.countDocuments({ sessionId: session._id }),
      createdAt: session.createdAt
    })));
    return res.json(history);
  } catch (error) { return next(error); }
});

app.get("/api/protected", authMiddleware, (req, res) => {
  res.json({ message: "You have accessed a protected route.", userId: req.userId });
});

app.use("/api", (_req, res) => res.status(404).json({ message: "API endpoint not found." }));

app.use((error, _req, res, _next) => {
  console.error("[API Error]", error.message);
  if (error instanceof SyntaxError && error.status === 400 && "body" in error) return res.status(400).json({ message: "Request body contains invalid JSON." });
  if (error.message === "Origin is not allowed by CORS") {
    return res.status(403).json({ message: "This application origin is not allowed." });
  }
  if (error.name === "ValidationError") return res.status(400).json({ message: "Submitted data is invalid." });
  if (error.name === "CastError") return res.status(400).json({ message: "Invalid resource identifier." });
  return res.status(500).json({ message: "An unexpected server error occurred. Please try again." });
});

const PORT = Number(process.env.PORT) || 5000;
connectDB().finally(() => {
  app.listen(PORT, () => console.log(`API listening on port ${PORT}`));
});

module.exports = app;
