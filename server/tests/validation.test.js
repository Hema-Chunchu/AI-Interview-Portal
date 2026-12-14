const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeEmail, isValidEmail, validatePassword, isValidName } = require("../utils/validation");

test("normalizes email by trimming and lowercasing", () => {
  assert.equal(normalizeEmail("  Candidate@GMAIL.COM "), "candidate@gmail.com");
});

test("accepts ordinary email addresses", () => {
  assert.equal(isValidEmail("candidate@gmail.com"), true);
  assert.equal(isValidEmail("hema.chunchu@outlook.in"), true);
});

test("rejects malformed email addresses", () => {
  for (const email of ["", "candidate", "candidate@", "@gmail.com", "a b@gmail.com", "a@gmail", "a@@gmail.com"]) {
    assert.equal(isValidEmail(email), false, `Expected invalid email: ${email}`);
  }
});

test("enforces a bounded password length", () => {
  assert.equal(validatePassword("correct-horse-1"), true);
  assert.equal(validatePassword("short"), false);
  assert.equal(validatePassword("x".repeat(129)), false);
  assert.equal(validatePassword(null), false);
});

test("validates names without accepting blank or oversized values", () => {
  assert.equal(isValidName("Hema Chunchu"), true);
  assert.equal(isValidName("  "), false);
  assert.equal(isValidName("A"), false);
  assert.equal(isValidName("x".repeat(81)), false);
});
