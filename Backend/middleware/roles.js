function requireRole() {
  return (_req, _res, next) => next();
}

module.exports = { requireRole };
