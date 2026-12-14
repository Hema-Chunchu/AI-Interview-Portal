const mongoose = require("mongoose");

const questionSchema = new mongoose.Schema({
    sessionId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Session",
        required: true
    },

    order: {
        type: Number,
        default: 0
    },

    text: {
        type: String,
        required: true
    },

    transcript: {
        type: String,
        default: ""
    },

    feedback: {
        type: String,
        default: ""
    },

    score: {
        type: Number,
        default: 0
    },

    recordingUrl: {
        type: String,
        default: ""
    }
});

questionSchema.index({ sessionId: 1, order: 1 });

module.exports = mongoose.model("Question", questionSchema);