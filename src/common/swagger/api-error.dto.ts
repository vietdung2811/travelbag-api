import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional, ApiResponse } from '@nestjs/swagger';

export class ApiErrorDto {
  @ApiProperty({ example: 'VALIDATION_FAILED' })
  code!: string;

  @ApiProperty({ example: 'The request is invalid.' })
  message!: string;

  @ApiPropertyOptional({
    description: 'Field name → list of validation messages',
    type: 'object',
    additionalProperties: { type: 'array', items: { type: 'string' } },
    example: { name: ['name should not be empty'] },
  })
  errors?: Record<string, string[]>;

  @ApiPropertyOptional({
    description: 'Present on TRIP_VERSION_CONFLICT: the version on the server',
    example: 4,
  })
  currentVersion?: number;
}

const DESCRIPTIONS: Record<number, string> = {
  400: 'Validation failed (VALIDATION_FAILED, INVALID_IF_MATCH)',
  401: 'Missing or invalid credentials (UNAUTHORIZED, INVALID_CREDENTIALS, INVALID_REFRESH_TOKEN)',
  403: 'Trip role does not allow this (TRIP_EDIT_FORBIDDEN, TRIP_OWNER_REQUIRED, TRIP_DETAILS_OWNER_ONLY)',
  404: 'Not found, or not a member of the trip (TRIP_NOT_FOUND, USER_NOT_FOUND)',
  409: 'Conflict (TRIP_VERSION_CONFLICT, TRIP_STATUS_CONFLICT, TRIP_ID_ALREADY_EXISTS, EMAIL_ALREADY_EXISTS)',
  428: 'If-Match header is required (IF_MATCH_REQUIRED)',
};

export const ApiErrors = (...statuses: number[]) =>
  applyDecorators(
    ...statuses.map((status) =>
      ApiResponse({
        status,
        description: DESCRIPTIONS[status] ?? 'Error',
        type: ApiErrorDto,
      }),
    ),
  );
