const requiredVariables = ['MONGODB_URI', 'JWT_SIGNING_KEY'];
const numericVariables = [
  'PORT',
  'ACCESS_TOKEN_MINUTES',
  'REFRESH_TOKEN_DAYS',
  'PASSWORD_RESET_TTL_MINUTES',
  'GOOGLE_DAILY_CAP_AUTOCOMPLETE',
  'GOOGLE_DAILY_CAP_DETAILS',
  'GOOGLE_DAILY_CAP_NEARBY',
  'GOOGLE_DAILY_CAP_PHOTO',
];

export const validateEnv = (
  config: Record<string, unknown>,
): Record<string, unknown> => {
  const missing = requiredVariables.filter((key) => {
    const value = config[key];
    return typeof value !== 'string' || value.trim().length === 0;
  });

  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variables: ${missing.join(', ')}`,
    );
  }

  if (String(config.JWT_SIGNING_KEY).length < 32) {
    throw new Error('JWT_SIGNING_KEY must be at least 32 characters long');
  }

  for (const key of numericVariables) {
    const value = config[key];
    if (value !== undefined && value !== '' && Number.isNaN(Number(value))) {
      throw new Error(`${key} must be a number`);
    }
  }

  return config;
};
