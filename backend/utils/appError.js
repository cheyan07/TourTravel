// Custom Error class used to handle operational errors in the application
// Operational errors are trusted errors that we expect and handle gracefully
// (e.g. invalid input, authentication issues, resource not found)

class AppError extends Error {
  constructor(message, statusCode, retryAfter = undefined) {
    // Call the parent Error class constructor
    // This sets the error message and creates the stack trace
    super(message);

    // HTTP status code associated with the error (e.g. 400, 401, 404, 429)
    this.statusCode = statusCode;

    // Status used in API responses
    // 429 / 5xx -> "error", other 4xx -> "fail"
    this.status = statusCode === 429 ? 'error' : `${statusCode}`.startsWith('4') ? 'fail' : 'error';

    if (typeof retryAfter === 'number' && retryAfter > 0) {
      this.retryAfter = retryAfter;
    }

    // Marks this error as an operational (trusted) error
    // This flag is used in production to decide
    // whether the error message can be safely shown to the client
    this.isOperational = true;

    // Removes this constructor function from the stack trace
    // This keeps the stack trace clean and focused on the actual error location
    Error.captureStackTrace(this, this.constructor);
  }
}

module.exports = AppError;
