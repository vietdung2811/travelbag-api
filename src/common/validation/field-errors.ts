import { ValidationError } from 'class-validator';

const flatten = (
  errors: ValidationError[],
  parent?: string,
): Record<string, string[]> => {
  const result: Record<string, string[]> = {};

  for (const error of errors) {
    const path = parent ? `${parent}.${error.property}` : error.property;
    const messages = error.constraints ? Object.values(error.constraints) : [];

    if (messages.length > 0) {
      result[path] = messages;
    }

    if (error.children && error.children.length > 0) {
      Object.assign(result, flatten(error.children, path));
    }
  }

  return result;
};

export const toFieldErrors = (
  errors: ValidationError[],
): Record<string, string[]> => {
  const fields = flatten(errors);
  return Object.keys(fields).length > 0
    ? fields
    : { request: ['The supplied value is invalid.'] };
};
