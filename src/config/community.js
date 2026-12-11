export const community = Object.freeze({
  usernamePattern: "[a-zA-Z0-9_]{3,32}",
  passwordMin: 15,
  passwordMax: 128,
  messageLimit: 500,
  recentMessages: 60,
  pollMs: 8000,
  cooldownMs: 3000,
  retentionDays: 30,
  authAttemptsPerMinute: 5,
});
