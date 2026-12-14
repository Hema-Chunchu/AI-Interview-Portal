const mongoose = require("mongoose");

const sessionSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true
    },

    role: {
        type: String,
        required: true
    },

    timeLimitMin: {
        type: Number,
        enum: [15, 30, 45],
        default: 30
    },

    score: {
        type: Number,
        default: 0
    },

    summary: {
        type: String,
        default: ""
    },

    status: {
        type: String,
        enum: ["in-progress", "completed"],
        default: "in-progress"
    },

    createdAt: {
        type: Date,
        default: Date.now
    }
});

sessionSchema.index({ userId: 1, createdAt: -1 });

module.exports = mongoose.model("Session", sessionSchema);