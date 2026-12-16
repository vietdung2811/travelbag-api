import { applyDecorators, UseGuards } from '@nestjs/common';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { UserThrottlerGuard } from '../guards/user-throttler.guard';

export type RateLimitPolicy = 'trip-sharing' | 'photo-upload' | 'tracking';

const POLICY_LIMITS: Record<RateLimitPolicy, { limit: number; ttl: number }> = {
  'trip-sharing': { limit: 60, ttl: 60_000 },
  'photo-upload': { limit: 10, ttl: 60_000 },
  tracking: { limit: 60, ttl: 60_000 },
};

const ALL_POLICIES: RateLimitPolicy[] = [
  'trip-sharing',
  'photo-upload',
  'tracking',
];

export const RateLimit = (policy: RateLimitPolicy) => {
  const skipped: Record<string, boolean> = {};
  for (const name of ALL_POLICIES) {
    if (name !== policy) {
      skipped[name] = true;
    }
  }
  return applyDecorators(
    UseGuards(UserThrottlerGuard),
    SkipThrottle(skipped),
    Throttle({ [policy]: POLICY_LIMITS[policy] }),
  );
};
