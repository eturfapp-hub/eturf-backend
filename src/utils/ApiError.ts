export class ApiError extends Error {
  statusCode: number;
  data: null;
  success: false;
  errors: unknown[];
  code?: string;

  constructor(statusCode: number, message = 'Something went wrong', errors: unknown[] = [], code?: string) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.data = null;
    this.success = false;
    this.errors = errors;
    this.code = code;
    Error.captureStackTrace(this, this.constructor);
  }
}

export class ConflictError extends ApiError {
  constructor(code: string, message = 'Conflict') {
    super(409, message, [], code);
  }
}

export class NotFoundError extends ApiError {
  constructor(message = 'Not found') {
    super(404, message);
  }
}
