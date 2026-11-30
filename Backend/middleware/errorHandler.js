const { fail } = require("../utils/apiResponse");

function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    return next(error);
  }

  let status = Number(error.status || error.statusCode || 500);
  let code = error.code || "INTERNAL_ERROR";
  let message = error.message || "The backend encountered an unexpected error.";

  if (error.name === "ValidationError") {
    status = 400;
    code = "VALIDATION_ERROR";
  } else if (error.code === 11000) {
    status = 409;
    code = "DUPLICATE_KEY";
    message = "A record with these values already exists.";
  } else if (status >= 500) {
    code = "INTERNAL_ERROR";
    message = "The backend encountered an unexpected error.";
  }

  return fail(res, code, message, status);
}

module.exports = errorHandler;
