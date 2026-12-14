const User = require("../models/User");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const { normalizeEmail, isValidEmail, validatePassword, isValidName } = require("../utils/validation");

const ensureDatabase = (res) => {
  if (mongoose.connection.readyState !== 1) {
    res.status(503).json({ message: "Database is unavailable. Please try again shortly." });
    return false;
  }
  return true;
};

const generateToken = (userId) => {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) throw new Error("JWT_SECRET must be configured with at least 32 characters.");
  return jwt.sign({ id: userId.toString() }, secret, { expiresIn: "2h", algorithm: "HS256" });
};

const publicUser = (user) => ({
  id: user._id.toString(),
  name: user.name,
  email: user.email,
  createdAt: user.createdAt
});

const registerUser = async (req, res) => {
  try {
    const name = typeof req.body.name === "string" ? req.body.name.trim() : "";
    const email = normalizeEmail(req.body.email);
    const password = req.body.password;
    const confirmPassword = req.body.confirmPassword;

    if (!isValidName(name)) return res.status(400).json({ message: "Name must contain between 2 and 80 characters." });
    if (!isValidEmail(email)) return res.status(400).json({ message: "Please provide a valid email address." });
    if (!validatePassword(password)) return res.status(400).json({ message: "Password must contain between 8 and 128 characters." });
    if (confirmPassword !== undefined && password !== confirmPassword) return res.status(400).json({ message: "Passwords do not match." });
    if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) return res.status(503).json({ message: "Server authentication is not configured. Set a strong JWT_SECRET." });
    if (!ensureDatabase(res)) return;

    const existing = await User.findOne({ email }).select("_id");
    if (existing) return res.status(409).json({ message: "An account with this email already exists. Please sign in." });

    const user = await User.create({ name, email, password: await bcrypt.hash(password, 12) });
    return res.status(201).json({ message: "Account created successfully.", token: generateToken(user._id), user: publicUser(user) });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: "An account with this email already exists. Please sign in." });
    console.error("[registerUser]", error.message);
    return res.status(500).json({ message: "Registration could not be completed. Please try again." });
  }
};

const loginUser = async (req, res) => {
  try {
    const email = normalizeEmail(req.body.email);
    const password = req.body.password;
    if (!email || email.length > 254 || !isValidEmail(email) || typeof password !== "string" || !password) {
      return res.status(400).json({ message: "Enter a valid email address and password." });
    }
    if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) return res.status(503).json({ message: "Server authentication is not configured. Set a strong JWT_SECRET." });
    if (!ensureDatabase(res)) return;
    const user = await User.findOne({ email }).select("+password");
    const passwordMatches = user ? await bcrypt.compare(password, user.password) : false;
    if (!user || !passwordMatches) return res.status(401).json({ message: "Invalid email or password." });
    return res.status(200).json({ message: "Login successful.", token: generateToken(user._id), user: publicUser(user) });
  } catch (error) {
    console.error("[loginUser]", error.message);
    return res.status(500).json({ message: "Login could not be completed. Please try again." });
  }
};

// Social login is deliberately disabled until a real provider ID-token verifier is configured.
const socialLogin = async (_req, res) => res.status(501).json({
  message: "Social sign-in is not configured. Please use email and password."
});

const getMe = async (req, res) => {
  try {
    if (!ensureDatabase(res)) return;
    const user = await User.findById(req.userId).select("-password");
    if (!user) return res.status(404).json({ message: "User account not found." });
    return res.status(200).json({ user: publicUser(user) });
  } catch (error) {
    console.error("[getMe]", error.message);
    return res.status(500).json({ message: "Could not load your account." });
  }
};

module.exports = { registerUser, loginUser, socialLogin, getMe };
