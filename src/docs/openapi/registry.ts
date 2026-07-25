import { extendZodWithOpenApi, OpenAPIRegistry } from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';

// Extend Zod prototype with OpenAPI methods (.openapi())
extendZodWithOpenApi(z);

export const registry = new OpenAPIRegistry();
