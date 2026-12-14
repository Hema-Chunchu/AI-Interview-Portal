const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const normalizeEmail = (value) => String(value || "").trim().toLowerCase();
const isValidEmail = (value) => {
  const email = normalizeEmail(value);
  return email.length <= 254 && EMAIL_PATTERN.test(email);
};
const validatePassword = (value) => (
  typeof value === "string" && value.length >= 8 && value.length <= 72 && Buffer.byteLength(value, "utf8") <= 72
);
const isValidName = (value) => (
  typeof value === "string" && value.trim().length >= 2 && value.trim().length <= 80
);

module.exports = { normalizeEmail, isValidEmail, validatePassword, isValidName };
