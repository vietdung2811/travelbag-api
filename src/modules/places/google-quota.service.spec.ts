import { ConfigService } from '@nestjs/config';
import { Model } from 'mongoose';
import { MetricsService } from '../health/metrics.service';
import { ExternalQuotaUsageDocument } from './external-quota-usage.schema';
import { GoogleQuotaService } from './google-quota.service';

const build = (caps = { autocomplete: 2, details: 2, nearby: 2, photo: 2 }) => {
  const usage = {
    findOneAndUpdate: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn(),
  };
  const metrics = {
    recordExternalQuotaUsed: jest.fn(),
    recordExternalQuotaBlocked: jest.fn(),
  };
  const config = {
    getOrThrow: () => ({
      apiKey: 'key',
      regionCode: 'VN',
      languageCode: 'vi',
      quota: {
        autocompleteDailyCap: caps.autocomplete,
        detailsDailyCap: caps.details,
        nearbyDailyCap: caps.nearby,
        photoDailyCap: caps.photo,
      },
    }),
  } as unknown as ConfigService;

  return {
    service: new GoogleQuotaService(
      config,
      usage as unknown as Model<ExternalQuotaUsageDocument>,
      metrics as unknown as MetricsService,
    ),
    usage,
    metrics,
  };
};

describe('GoogleQuotaService', () => {
  it('increments usage atomically when under cap', async () => {
    const { service, usage, metrics } = build();
    usage.findOneAndUpdate.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ count: 1 }),
    });

    await expect(service.consume('autocomplete')).resolves.toBeUndefined();
    expect(metrics.recordExternalQuotaUsed).toHaveBeenCalledWith(
      'google',
      'autocomplete',
    );
  });

  it('creates a new daily bucket on first call of the day', async () => {
    const { service, usage, metrics } = build();
    usage.findOneAndUpdate.mockReturnValue({
      exec: jest.fn().mockResolvedValue(null),
    });
    usage.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue(null),
    });
    usage.create.mockResolvedValue({ count: 1 });

    await expect(service.consume('details')).resolves.toBeUndefined();
    expect(usage.create).toHaveBeenCalledTimes(1);
    expect(metrics.recordExternalQuotaUsed).toHaveBeenCalledWith(
      'google',
      'details',
    );
  });

  it('recovers cleanly from a duplicate-key race on first daily creation', async () => {
    const { service, usage, metrics } = build();
    usage.findOneAndUpdate
      .mockReturnValueOnce({ exec: jest.fn().mockResolvedValue(null) })
      .mockReturnValueOnce({ exec: jest.fn().mockResolvedValue({ count: 2 }) });
    usage.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue(null),
    });
    usage.create.mockRejectedValue({ code: 11000 });

    await expect(service.consume('photo')).resolves.toBeUndefined();
    expect(metrics.recordExternalQuotaUsed).toHaveBeenCalledWith(
      'google',
      'photo',
    );
  });

  it('blocks with 503 GOOGLE_QUOTA_EXCEEDED when daily cap is reached', async () => {
    const { service, usage, metrics } = build();
    usage.findOneAndUpdate.mockReturnValue({
      exec: jest.fn().mockResolvedValue(null),
    });
    usage.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ count: 2 }),
    });

    await expect(service.consume('nearby')).rejects.toMatchObject({
      status: 503,
      code: 'GOOGLE_QUOTA_EXCEEDED',
    });
    expect(metrics.recordExternalQuotaBlocked).toHaveBeenCalledWith(
      'google',
      'nearby',
    );
  });

  it('blocks immediately when cap is configured to 0', async () => {
    const { service, usage, metrics } = build({
      autocomplete: 0,
      details: 2,
      nearby: 2,
      photo: 2,
    });

    await expect(service.consume('autocomplete')).rejects.toMatchObject({
      status: 503,
      code: 'GOOGLE_QUOTA_EXCEEDED',
    });
    expect(usage.findOneAndUpdate).not.toHaveBeenCalled();
    expect(metrics.recordExternalQuotaBlocked).toHaveBeenCalledWith(
      'google',
      'autocomplete',
    );
  });
});
