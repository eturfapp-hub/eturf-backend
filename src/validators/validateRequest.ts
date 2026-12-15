import { Request, Response, NextFunction } from 'express';
import type { ZodObject } from 'zod';

export interface RequestValidationSchemas {
  body?: ZodObject;
  query?: ZodObject;
  params?: ZodObject;
  headers?: ZodObject;
}

export function validateRequest(schemas: RequestValidationSchemas) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      if (schemas.body) {
        req.body = await schemas.body.parseAsync(req.body);
      }
      if (schemas.query) {
        req.query = (await schemas.query.parseAsync(req.query)) as any;
      }
      if (schemas.params) {
        req.params = (await schemas.params.parseAsync(req.params)) as any;
      }
      if (schemas.headers) {
        req.headers = (await schemas.headers.parseAsync(req.headers)) as any;
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}
