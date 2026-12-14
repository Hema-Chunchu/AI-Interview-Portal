const User = require("../models/User");
const Session = require("../models/Session");
const Question = require("../models/Question");
const bcrypt = require("bcryptjs");

const DEFAULT_INTERVIEW_SETTINGS = {
  level: "Mid Level", questionCount: 4, timeLimitMin: 30,
  topics: ["React", "Node.js"], voice: true, instantFeedback: true, saveRecordings: true
};
const DEFAULT_NOTIFICATION_SETTINGS = {
  reportReady: true, weeklySummary: true, practiceReminders: true, productUpdates: false
};
const ALLOWED_ROLES = ["Frontend", "Backend", "Full Stack", "System Design"];
const ALLOWED_LEVELS = ["Junior", "Mid Level", "Senior"];
const ALLOWED_COUNTS = [3, 4, 6];
const ALLOWED_TIMES = [15, 30, 45];

const getUserSettings = async (req, res) => {
  try {
    const user = await User.findById(req.userId).select("-password");
    if (!user) return res.status(404).json({ message: "User account not found." });
    return res.json({
      name: user.name || "", email: user.email || "", college: user.college || "",
      targetRole: user.targetRole || "Full Stack", authProvider: user.authProvider || "email",
      interview: { ...DEFAULT_INTERVIEW_SETTINGS, ...(user.interview?.toObject?.() || user.interview || {}) },
      notifications: { ...DEFAULT_NOTIFICATION_SETTINGS, ...(user.notifications?.toObject?.() || user.notifications || {}) }
    });
  } catch (error) {
    console.error("[getUserSettings]", error.message);
    return res.status(500).json({ message: "Could not load account settings." });
  }
};

const updateUserSettings = async (req, res) => {
  try {
    const user = await User.findById(req.userId);
    if (!user) return res.status(404).json({ message: "User account not found." });
    const body = req.body || {};
    if (body.name !== undefined) {
      if (typeof body.name !== "string" || body.name.trim().length < 2 || body.name.trim().length > 80) return res.status(400).json({ message: "Name must contain between 2 and 80 characters." });
      user.name = body.name.trim();
    }
    if (body.college !== undefined) {
      if (typeof body.college !== "string" || body.college.length > 120) return res.status(400).json({ message: "College must be 120 characters or fewer." });
      user.college = body.college.trim();
    }
    if (body.targetRole !== undefined) {
      if (!ALLOWED_ROLES.includes(body.targetRole)) return res.status(400).json({ message: "Invalid target role selected." });
      user.targetRole = body.targetRole;
    }
    if (body.interview !== undefined) {
      if (!body.interview || typeof body.interview !== "object" || Array.isArray(body.interview)) return res.status(400).json({ message: "Interview settings must be an object." });
      const old = { ...DEFAULT_INTERVIEW_SETTINGS, ...(user.interview?.toObject?.() || user.interview || {}) };
      const next = { ...old };
      const input = body.interview;
      if (input.level !== undefined) { if (!ALLOWED_LEVELS.includes(input.level)) return res.status(400).json({ message: "Invalid interview level." }); next.level = input.level; }
      if (input.questionCount !== undefined) { if (!ALLOWED_COUNTS.includes(Number(input.questionCount))) return res.status(400).json({ message: "Question count must be 3, 4, or 6." }); next.questionCount = Number(input.questionCount); }
      if (input.timeLimitMin !== undefined) { if (!ALLOWED_TIMES.includes(Number(input.timeLimitMin))) return res.status(400).json({ message: "Time limit must be 15, 30, or 45 minutes." }); next.timeLimitMin = Number(input.timeLimitMin); }
      if (input.topics !== undefined) { if (!Array.isArray(input.topics) || input.topics.length > 12 || input.topics.some((t) => typeof t !== "string" || t.trim().length > 40)) return res.status(400).json({ message: "Topics must be a list of up to 12 short labels." }); next.topics = [...new Set(input.topics.map((t) => t.trim()).filter(Boolean))]; }
      for (const key of ["voice", "instantFeedback", "saveRecordings"]) if (input[key] !== undefined) { if (typeof input[key] !== "boolean") return res.status(400).json({ message: key + " must be true or false." }); next[key] = input[key]; }
      user.interview = next;
    }
    if (body.notifications !== undefined) {
      if (!body.notifications || typeof body.notifications !== "object" || Array.isArray(body.notifications)) return res.status(400).json({ message: "Notification settings must be an object." });
      const next = { ...DEFAULT_NOTIFICATION_SETTINGS, ...(user.notifications?.toObject?.() || user.notifications || {}) };
      for (const key of Object.keys(DEFAULT_NOTIFICATION_SETTINGS)) if (body.notifications[key] !== undefined) {
        if (typeof body.notifications[key] !== "boolean") return res.status(400).json({ message: key + " must be true or false." });
        next[key] = body.notifications[key];
      }
      user.notifications = next;
    }
    await user.save();
    return res.json({ message: "Settings updated successfully.", settings: {
      name: user.name, email: user.email, college: user.college, targetRole: user.targetRole,
      authProvider: user.authProvider, interview: user.interview, notifications: user.notifications
    } });
  } catch (error) {
    console.error("[updateUserSettings]", error.message);
    return res.status(500).json({ message: "Settings could not be saved. Please try again." });
  }
};

const updatePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword, confirmPassword } = req.body || {};
    if (typeof currentPassword !== "string" || typeof newPassword !== "string" || typeof confirmPassword !== "string") return res.status(400).json({ message: "Please fill in all password fields." });
    if (newPassword.length < 8 || newPassword.length > 72 || Buffer.byteLength(newPassword, "utf8") > 72) return res.status(400).json({ message: "New password must contain between 8 and 72 UTF-8 bytes." });
    if (newPassword !== confirmPassword) return res.status(400).json({ message: "New password and confirm password do not match." });
    const user = await User.findById(req.userId).select("+password");
    if (!user) return res.status(404).json({ message: "User account not found." });
    if (user.authProvider !== "email") return res.status(400).json({ message: "Password change is not available for this sign-in method." });
    if (!(await bcrypt.compare(currentPassword, user.password))) return res.status(400).json({ message: "Current password is incorrect." });
    user.password = await bcrypt.hash(newPassword, 12);
    await user.save();
    return res.json({ message: "Password updated successfully." });
  } catch (error) {
    console.error("[updatePassword]", error.message);
    return res.status(500).json({ message: "Password could not be updated." });
  }
};

const deleteAccount = async (req, res) => {
  try {
    const user = await User.findById(req.userId).select("_id");
    if (!user) return res.status(404).json({ message: "User account not found." });
    const sessions = await Session.find({ userId: user._id }).select("_id");
    const sessionIds = sessions.map((session) => session._id);
    if (sessionIds.length) await Question.deleteMany({ sessionId: { $in: sessionIds } });
    await Session.deleteMany({ userId: user._id });
    await User.deleteOne({ _id: user._id });
    return res.json({ success: true, message: "Account and associated interview data deleted." });
  } catch (error) {
    console.error("[deleteAccount]", error.message);
    return res.status(500).json({ message: "Account could not be deleted. Please try again." });
  }
};

module.exports = { getUserSettings, updateUserSettings, updatePassword, deleteAccount };
