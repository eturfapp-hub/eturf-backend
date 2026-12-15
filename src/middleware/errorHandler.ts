import { Request, Response, NextFunction } from 'express';
import { ZodError, flattenError } from 'zod';
import { Error as MongooseError } from 'mongoose';
import { MulterError } from 'multer';
import { ApiError } from '../utils/ApiError';
import { ApiResponse } from '../utils/ApiResponse';
import { MAX_FILE_SIZE_BYTES } from './multer.middleware';
import { logger } from '../utils/logger';
import { captureException } from '../utils/monitoring';

const MAX_UPLOAD_SIZE_MB = MAX_FILE_SIZE_BYTES / (1024 * 1024);

export function errorHandler(err: Error, req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof ZodError) {
    res.status(400).json(new ApiResponse(400, { details: flattenError(err).fieldErrors }, 'Validation error'));
    return;
  }

  if (err instanceof MulterError) {
    const message =
      err.code === 'LIMIT_FILE_SIZE'
        ? `File too large. Maximum size is ${MAX_UPLOAD_SIZE_MB}MB.`
        : err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE'
          ? 'Too many files uploaded.'
          : err.message;
    res.status(400).json(new ApiResponse(400, null, message));
    return;
  }

  if (err instanceof ApiError) {
    res.status(err.statusCode).json({
      ...new ApiResponse(err.statusCode, err.errors.length ? { errors: err.errors } : null, err.message),
      code: err.code,
    });
    return;
  }

  // Errors raised by the body parser (and other http-errors producers) carry their own 4xx status. Without this they
  // fall through to the 500 branch: an oversized body or broken JSON would look like a server fault.
  const http = err as { status?: number; statusCode?: number; type?: string; expose?: boolean };
  const httpStatus = http.status ?? http.statusCode;
  if (typeof httpStatus === 'number' && httpStatus >= 400 && httpStatus < 500 && http.expose) {
    const message =
      http.type === 'entity.too.large' ? 'Request body is too large'
      : http.type === 'entity.parse.failed' ? 'Malformed JSON body'
      : 'Bad request';
    res.status(httpStatus).json(new ApiResponse(httpStatus, null, message));
    return;
  }

  if (err instanceof MongooseError.ValidationError) {
    const details = Object.fromEntries(Object.entries(err.errors).map(([k, e]) => [k, [e.message]]));
    res.status(400).json(new ApiResponse(400, { details }, 'Validation error'));
    return;
  }

  if ((err as { code?: number }).code === 11000) {
    res.status(409).json({ ...new ApiResponse(409, null, 'That record already exists'), code: 'DUPLICATE' });
    return;
  }

  if (err instanceof MongooseError.CastError) {
    res.status(400).json(new ApiResponse(400, null, `Invalid ${err.path}: ${err.value}`));
    return;
  }

  // Unexpected failure: the client gets a generic message, the log and the monitoring hook get the detail. The request id
  // (also in the X-Request-Id header) lets a customer report be matched to this entry.
  const requestId = res.locals.requestId as string | undefined;
  const context = { requestId, method: req.method, route: req.route?.path !== undefined ? `${req.baseUrl}${req.route.path}` : '(unmatched)', ...(req.user ? { userId: String(req.user._id), role: req.user.role } : {}) };
  logger.error('unhandled error', { ...context, err });
  captureException(err, context);
  res.status(500).json(new ApiResponse(500, null, 'Internal server error'));
}
