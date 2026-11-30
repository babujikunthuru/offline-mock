const test = require("node:test");
const assert = require("node:assert/strict");
const { ok, fail } = require("../utils/apiResponse");
const errorHandler = require("../middleware/errorHandler");

function mockResponse() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

test("success envelope helper uses expected shape", () => {
  const res = mockResponse();
  ok(res, { status: "ok" });
  assert.deepEqual(res.body, {
    success: true,
    data: { status: "ok" },
  });
});

test("failure envelope helper uses expected shape", () => {
  const res = mockResponse();
  fail(res, "NOT_FOUND", "Missing route", 404);
  assert.equal(res.statusCode, 404);
  assert.deepEqual(res.body, {
    success: false,
    error: { code: "NOT_FOUND", message: "Missing route" },
  });
});

test("validation errors are converted to failure envelopes", () => {
  const res = mockResponse();
  const error = new Error("Invalid name");
  error.name = "ValidationError";
  errorHandler(error, {}, res, () => {});
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.success, false);
  assert.equal(res.body.error.code, "VALIDATION_ERROR");
});
