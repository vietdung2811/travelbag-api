import { ApiError } from '../../common/errors/api-error';
import { MetricsService } from '../health/metrics.service';
import { R2Service } from '../media/r2.service';
import { GooglePlacesClient } from './google-places.client';
import { GoogleQuotaService } from './google-quota.service';
import { PlacesRepository } from './places.repository';
import { PlacesService } from './places.service';

const build = () => {
  const client = {
    enabled: true,
    regionCode: 'VN',
    autocomplete: jest.fn(),
    getDetails: jest.fn(),
    getHometownDetails: jest.fn(),
    searchNearby: jest.fn(),
    reverseGeocodeArea: jest.fn(),
    fetchPhoto: jest.fn(),
  };
  const repository = {
    findValidPlace: jest.fn(),
    findValidPlaces: jest.fn(),
    upsertDetailedPlace: jest.fn(),
    upsertBasicPlace: jest.fn(),
    findTrending: jest.fn(),
    findSuggestionCache: jest.fn(),
    saveSuggestionCache: jest.fn(),
    findAutocompleteCache: jest.fn(),
    saveAutocompleteCache: jest.fn(),
  };
  const quota = {
    consume: jest.fn().mockResolvedValue(undefined),
  };
  const r2 = {
    getCachedObject: jest.fn().mockResolvedValue(null),
    putCachedObject: jest.fn().mockResolvedValue(undefined),
  };
  const metrics = {
    recordPlacesCache: jest.fn(),
  };

  return {
    service: new PlacesService(
      client as unknown as GooglePlacesClient,
      repository as unknown as PlacesRepository,
      quota as unknown as GoogleQuotaService,
      r2 as unknown as R2Service,
      metrics as unknown as MetricsService,
    ),
    client,
    repository,
    quota,
    r2,
    metrics,
  };
};

describe('PlacesService cost and quota guard', () => {
  it('returns cached autocomplete predictions without calling Google or consuming quota', async () => {
    const { service, client, repository, quota, metrics } = build();
    repository.findAutocompleteCache.mockResolvedValue({
      suggestions: [
        {
          providerPlaceId: 'ChIJ-1',
          text: 'Hồ Hoàn Kiếm, Hà Nội',
          mainText: 'Hồ Hoàn Kiếm',
          secondaryText: 'Hà Nội',
        },
      ],
    });

    const result = await service.autocomplete({ input: '  Hồ Hoàn Kiếm ' });

    expect(result.suggestions).toHaveLength(1);
    expect(quota.consume).not.toHaveBeenCalled();
    expect(client.autocomplete).not.toHaveBeenCalled();
    expect(metrics.recordPlacesCache).toHaveBeenCalledWith(
      'autocomplete',
      'hit',
    );
  });

  it('consumes quota and populates autocomplete cache on miss', async () => {
    const { service, client, repository, quota, metrics } = build();
    repository.findAutocompleteCache.mockResolvedValue(null);
    client.autocomplete.mockResolvedValue([
      {
        placeId: 'ChIJ-2',
        text: 'Đà Lạt, Lâm Đồng',
        mainText: 'Đà Lạt',
        secondaryText: 'Lâm Đồng',
        types: ['locality'],
      },
    ]);

    const result = await service.autocomplete({ input: 'Đà Lạt' });

    expect(result.suggestions[0].providerPlaceId).toBe('ChIJ-2');
    expect(quota.consume).toHaveBeenCalledWith('autocomplete');
    expect(repository.saveAutocompleteCache).toHaveBeenCalledTimes(1);
    expect(metrics.recordPlacesCache).toHaveBeenCalledWith(
      'autocomplete',
      'miss',
    );
  });

  it('serves place photos directly from R2 cache without calling Google', async () => {
    const { service, client, quota, r2, metrics } = build();
    const cachedBytes = Buffer.from('cached-jpeg');
    r2.getCachedObject.mockResolvedValue({
      bytes: cachedBytes,
      contentType: 'image/jpeg',
    });

    const result = await service.photo('ChIJ-1');

    expect(result).toEqual({ bytes: cachedBytes, contentType: 'image/jpeg' });
    expect(quota.consume).not.toHaveBeenCalled();
    expect(client.fetchPhoto).not.toHaveBeenCalled();
    expect(metrics.recordPlacesCache).toHaveBeenCalledWith('photo', 'hit');
  });

  it('fetches photo from Google on R2 miss, consumes quota and writes to R2 cache', async () => {
    const { service, client, repository, quota, r2, metrics } = build();
    const fetchedBytes = Buffer.from('google-jpeg');
    repository.findValidPlace.mockResolvedValue({
      providerPlaceId: 'ChIJ-1',
      photoResourceName: 'places/ChIJ-1/photos/p1',
      isDetailed: true,
    });
    client.fetchPhoto.mockResolvedValue({
      bytes: fetchedBytes,
      contentType: 'image/jpeg',
    });

    const result = await service.photo('ChIJ-1');

    expect(result.bytes).toEqual(fetchedBytes);
    expect(quota.consume).toHaveBeenCalledWith('photo');
    expect(r2.putCachedObject).toHaveBeenCalledTimes(1);
    expect(metrics.recordPlacesCache).toHaveBeenCalledWith('photo', 'miss');
  });

  it('stops before calling Google when daily quota cap is exceeded', async () => {
    const { service, client, repository, quota } = build();
    repository.findAutocompleteCache.mockResolvedValue(null);
    quota.consume.mockRejectedValue(
      new ApiError(503, 'GOOGLE_QUOTA_EXCEEDED', 'Daily cap reached.'),
    );

    await expect(service.autocomplete({ input: 'Sapa' })).rejects.toMatchObject(
      {
        status: 503,
        code: 'GOOGLE_QUOTA_EXCEEDED',
      },
    );
    expect(client.autocomplete).not.toHaveBeenCalled();
  });
});
