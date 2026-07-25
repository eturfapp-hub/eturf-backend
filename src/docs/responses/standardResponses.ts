import { registry } from '../openapi/registry';

export const errorSchemaRef = { $ref: '#/components/schemas/ApiError' };

export const responses = {
  200: registry.registerComponent('responses', '200_OK', {
    description: 'Success OK - Operation succeeded',
  }),

  201: registry.registerComponent('responses', '201_Created', {
    description: 'Created - Resource created successfully',
  }),

  204: registry.registerComponent('responses', '204_NoContent', {
    description: 'No Content - Request executed with no return content',
  }),

  400: registry.registerComponent('responses', '400_BadRequest', {
    description: 'Bad Request - Invalid payload, parameters, or schema validation failed',
    content: {
      'application/json': {
        schema: errorSchemaRef,
        example: {
          statusCode: 400,
          success: false,
          message: 'Invalid phone number or request parameters',
          code: 'VALIDATION_ERROR',
          data: null,
        },
      },
    },
  }),

  401: registry.registerComponent('responses', '401_Unauthorized', {
    description: 'Unauthorized - Missing or invalid Bearer JWT token',
    content: {
      'application/json': {
        schema: errorSchemaRef,
        example: {
          statusCode: 401,
          success: false,
          message: 'Access token expired or missing',
          code: 'AUTH_EXPIRED_TOKEN',
          data: null,
        },
      },
    },
  }),

  403: registry.registerComponent('responses', '403_Forbidden', {
    description: 'Forbidden - Insufficient role permissions (Player, Owner, Admin required)',
    content: {
      'application/json': {
        schema: errorSchemaRef,
        example: {
          statusCode: 403,
          success: false,
          message: 'Turf Owner privileges required to perform this operation',
          code: 'AUTH_FORBIDDEN',
          data: null,
        },
      },
    },
  }),

  404: registry.registerComponent('responses', '404_NotFound', {
    description: 'Not Found - Targeted resource, venue, or slot does not exist',
    content: {
      'application/json': {
        schema: errorSchemaRef,
        example: {
          statusCode: 404,
          success: false,
          message: 'Targeted venue or slot not found',
          code: 'VENUE_NOT_FOUND',
          data: null,
        },
      },
    },
  }),

  409: registry.registerComponent('responses', '409_Conflict', {
    description: 'Conflict - Slot already locked/booked or resource state conflict',
    content: {
      'application/json': {
        schema: errorSchemaRef,
        example: {
          statusCode: 409,
          success: false,
          message: 'Selected slot has already been booked by another user',
          code: 'SLOT_ALREADY_BOOKED',
          data: null,
        },
      },
    },
  }),

  422: registry.registerComponent('responses', '422_UnprocessableEntity', {
    description: 'Unprocessable Entity - Valid payload syntax but unprocessable business logic',
    content: {
      'application/json': {
        schema: errorSchemaRef,
        example: {
          statusCode: 422,
          success: false,
          message: 'Cannot book slots in the past',
          code: 'UNPROCESSABLE_ENTITY',
          data: null,
        },
      },
    },
  }),

  429: registry.registerComponent('responses', '429_TooManyRequests', {
    description: 'Too Many Requests - Rate limit exceeded or OTP cooldown active',
    content: {
      'application/json': {
        schema: errorSchemaRef,
        example: {
          statusCode: 429,
          success: false,
          message: 'Please wait 45s before requesting another verification code',
          code: 'OTP_COOLDOWN',
          data: null,
        },
      },
    },
  }),

  500: registry.registerComponent('responses', '500_InternalServerError', {
    description: 'Internal Server Error - Unexpected server crash or database failure',
    content: {
      'application/json': {
        schema: errorSchemaRef,
        example: {
          statusCode: 500,
          success: false,
          message: 'An unexpected internal error occurred. Please try again later.',
          code: 'INTERNAL_SERVER_ERROR',
          data: null,
        },
      },
    },
  }),
};
