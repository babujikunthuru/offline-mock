function log(level, message, details) {
  const entry = { level, message, timestamp: new Date().toISOString() };
  if (details) entry.details = details;
  console.log(JSON.stringify(entry));
}

module.exports = { log };
