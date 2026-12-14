const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");

const authMiddleware = (req, res, next) => {
  const authHeader = req.headers.authorization || "";
  const [scheme, token] = authHeader.split(" ");
  if (scheme !== "Bearer" || !token) {
    return res.status(401).json({ message: "Authentication is required." });
  }

  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    console.error("JWT_SECRET is missing or too short; authentication is disabled.");
    return res.status(503).json({ message: "Authentication is temporarily unavailable. Server configuration is incomplete." });
  }

  try {
    const decoded = jwt.verify(token, secret, { algorithms: ["HS256"] });
    if (!decoded.id || !mongoose.Types.ObjectId.isValid(decoded.id)) {
      return res.status(401).json({ message: "Invalid authentication token." });
    }
    req.userId = decoded.id;
    return next();
  } catch (_error) {
    return res.status(401).json({ message: "Your session is invalid or expired. Please sign in again." });
  }
};

module.exports = authMiddleware;
