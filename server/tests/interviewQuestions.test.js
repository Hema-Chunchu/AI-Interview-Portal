const test = require("node:test");
const assert = require("node:assert/strict");
const { interviewQuestions, getRandomQuestions } = require("../data/interviewQuestions");

test("interview catalogue exposes unique role names", () => {
  const roles = interviewQuestions.map((item) => item.role);
  assert.equal(new Set(roles).size, roles.length);
  assert.ok(roles.length > 0);
});

test("question selection returns the requested count for supported roles", () => {
  for (const role of interviewQuestions) {
    for (const count of [3, 4, 6]) {
      const selected = getRandomQuestions(role.role, count);
      assert.equal(selected.length, count);
      assert.equal(new Set(selected).size, selected.length);
    }
  }
});

test("question selection rejects an unknown role", () => {
  assert.deepEqual(getRandomQuestions("Unknown role", 4), []);
});
