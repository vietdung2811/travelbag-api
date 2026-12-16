import { ApiError } from '../../common/errors/api-error';
import { PlaceProvider } from '../../shared/enums/place-provider.enum';
import { TripStatus } from '../../shared/enums/trip-status.enum';
import { ItineraryDayDocument } from '../trips/itinerary-day.schema';
import { Trip } from '../trips/trip.schema';
import { GooglePlaceCacheDocument } from './google-place-cache.schema';
import { GooglePlacesClient } from './google-places.client';
import { PlacesRepository } from './places.repository';
import { PlacesService } from './places.service';

const cachedPlace = (
  overrides: Partial<GooglePlaceCacheDocument> = {},
): GooglePlaceCacheDocument =>
  ({
    providerPlaceId: 'ChIJ-1',
    name: 'Văn Miếu - Quốc Tử Giám',
    address: '58 Quốc Tử Giám, Hà Nội',
    latitude: 21.0277,
    longitude: 105.8355,
    viewport: {
      southwestLatitude: 21.01,
      southwestLongitude: 105.82,
      northeastLatitude: 21.04,
      northeastLongitude: 105.86,
    },
    types: ['tourist_attraction'],
    photoResourceName: 'places/ChIJ-1/photos/p1',
    rating: 4.7,
    userRatingCount: 12000,
    countryCode: 'VN',
    countryName: 'Vietnam',
    regionCode: 'VN',
    isDetailed: true,
    fetchedAt: new Date(),
    expiresAt: new Date(Date.now() + 86_400_000),
    ...overrides,
  }) as unknown as GooglePlaceCacheDocument;

const trip = (overrides: Partial<Trip> = {}): Trip => ({
  id: 'trip-1',
  ownerId: 'owner-1',
  members: [],
  invitation: null,
  name: 'Hà Nội',
  startDate: '2026-12-15',
  numberOfDays: 2,
  destinations: [
    {
      provider: PlaceProvider.Google,
      providerPlaceId: 'ChIJ-hanoi',
      placeId: null,
    },
  ],
  note: null,
  status: TripStatus.Draft,
  startedAt: null,
  completedAt: null,
  version: 1,
  ...overrides,
});

const dayWithStop = (
  latitude: number | null = 21.0285,
  longitude: number | null = 105.8542,
): ItineraryDayDocument =>
  ({
    tripId: 'trip-1',
    dayId: 'day-1',
    dayNumber: 1,
    date: '2026-12-15',
    version: 1,
    places: [
      {
        id: 'stop-1',
        dayId: 'day-1',
        position: 0,
        name: 'Hồ Hoàn Kiếm',
        note: null,
        provider: PlaceProvider.Google,
        providerPlaceId: 'ChIJ-existing',
        placeId: null,
        address: 'Hoàn Kiếm, Hà Nội',
        latitude,
        longitude,
        photo: null,
        startTime: null,
        endTime: null,
        activity: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ],
  }) as unknown as ItineraryDayDocument;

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
  } as unknown as GooglePlacesClient;

  const repository = {
    findValidPlace: jest.fn(),
    findValidPlaces: jest.fn(),
    upsertDetailedPlace: jest.fn(),
    upsertBasicPlace: jest.fn(),
    findTrending: jest.fn(),
    findSuggestionCache: jest.fn(),
    saveSuggestionCache: jest.fn(),
  } as unknown as PlacesRepository;

  return {
    service: new PlacesService(client, repository),
    client: client as unknown as {
      autocomplete: jest.Mock;
      getDetails: jest.Mock;
      getHometownDetails: jest.Mock;
      searchNearby: jest.Mock;
      reverseGeocodeArea: jest.Mock;
      fetchPhoto: jest.Mock;
    },
    repository: repository as unknown as {
      findValidPlace: jest.Mock;
      findValidPlaces: jest.Mock;
      upsertDetailedPlace: jest.Mock;
      upsertBasicPlace: jest.Mock;
      findTrending: jest.Mock;
      findSuggestionCache: jest.Mock;
      saveSuggestionCache: jest.Mock;
    },
  };
};

const expectApiError = (
  promise: Promise<unknown>,
  status: number,
  code: string,
) => expect(promise).rejects.toMatchObject<Partial<ApiError>>({ status, code });

describe('PlacesService', () => {
  describe('autocomplete', () => {
    it('maps Google predictions with attribution', async () => {
      const { service, client } = build();
      client.autocomplete.mockResolvedValue([
        {
          placeId: 'ChIJ-1',
          text: 'Văn Miếu, Hà Nội',
          mainText: 'Văn Miếu',
          secondaryText: 'Hà Nội',
          types: ['tourist_attraction'],
        },
      ]);

      const result = await service.autocomplete({
        input: 'Văn Miếu',
        sessionToken: '4bbaedc4-09a9-42a8-8e75-cf855d33ab63',
      });

      expect(result).toEqual({
        suggestions: [
          {
            providerPlaceId: 'ChIJ-1',
            text: 'Văn Miếu, Hà Nội',
            mainText: 'Văn Miếu',
            secondaryText: 'Hà Nội',
          },
        ],
        provider: 'google',
        requiresGoogleAttribution: true,
      });
    });
  });

  describe('areaAutocomplete', () => {
    it('classifies types and filters generic regions in hometown scope', async () => {
      const { service, client } = build();
      client.autocomplete.mockResolvedValue([
        {
          placeId: 'ChIJ-city',
          text: 'Đà Nẵng, Việt Nam',
          mainText: 'Đà Nẵng',
          secondaryText: 'Việt Nam',
          types: ['locality', 'political'],
        },
        {
          placeId: 'ChIJ-region',
          text: 'Miền Trung',
          mainText: 'Miền Trung',
          secondaryText: 'Việt Nam',
          types: ['colloquial_area'],
        },
      ]);

      const result = await service.areaAutocomplete({
        input: 'Đà Nẵng',
        scope: 'hometown',
      });

      expect(result.suggestions).toEqual([
        {
          providerPlaceId: 'ChIJ-city',
          text: 'Đà Nẵng, Việt Nam',
          mainText: 'Đà Nẵng',
          secondaryText: 'Việt Nam',
          type: 'city',
        },
      ]);
      expect(result.requiresGoogleAttribution).toBe(true);
    });
  });

  describe('details', () => {
    it('returns cached details without calling Google', async () => {
      const { service, client, repository } = build();
      repository.findValidPlace.mockResolvedValue(cachedPlace());

      const result = await service.details({ providerPlaceId: 'ChIJ-1' });

      expect(client.getDetails).not.toHaveBeenCalled();
      expect(result).toMatchObject({
        provider: 'google',
        providerPlaceId: 'ChIJ-1',
        name: 'Văn Miếu - Quốc Tử Giám',
        photo: '/v1/places/ChIJ-1/photo',
        countryCode: 'VN',
        requiresGoogleAttribution: true,
      });
    });

    it('fetches from Google on cache miss and stores detailed cache', async () => {
      const { service, client, repository } = build();
      repository.findValidPlace.mockResolvedValue(null);
      client.getDetails.mockResolvedValue({
        providerPlaceId: 'ChIJ-2',
        name: 'Chợ Bến Thành',
        address: 'Quận 1, TP.HCM',
        latitude: 10.7725,
        longitude: 106.698,
        viewport: null,
        types: ['market'],
        photoResourceName: null,
        rating: 4.3,
        userRatingCount: 5000,
        countryCode: 'VN',
        countryName: 'Vietnam',
      });

      const result = await service.details({
        providerPlaceId: 'ChIJ-2',
        sessionToken: '4bbaedc4-09a9-42a8-8e75-cf855d33ab63',
      });

      expect(client.getDetails).toHaveBeenCalledWith(
        'ChIJ-2',
        '4bbaedc4-09a9-42a8-8e75-cf855d33ab63',
      );
      expect(repository.upsertDetailedPlace).toHaveBeenCalledWith(
        expect.objectContaining({
          providerPlaceId: 'ChIJ-2',
          isDetailed: true,
          countryCode: 'VN',
        }),
      );
      expect(result.photo).toBeNull();
      expect(result.requiresGoogleAttribution).toBe(true);
    });
  });

  describe('hometownDetails', () => {
    it('resolves a city hometown without writing POI cache', async () => {
      const { service, client, repository } = build();
      client.getHometownDetails.mockResolvedValue({
        providerPlaceId: 'ChIJ-dn',
        formattedAddress: 'Đà Nẵng, Việt Nam',
        types: ['locality', 'political'],
      });

      const result = await service.hometownDetails({
        providerPlaceId: 'ChIJ-dn',
      });

      expect(result).toEqual({
        providerPlaceId: 'ChIJ-dn',
        text: 'Đà Nẵng, Việt Nam',
        type: 'city',
        requiresGoogleAttribution: true,
      });
      expect(repository.upsertDetailedPlace).not.toHaveBeenCalled();
    });

    it('rejects a non-hometown place type', async () => {
      const { service, client } = build();
      client.getHometownDetails.mockResolvedValue({
        providerPlaceId: 'ChIJ-poi',
        formattedAddress: 'Some Cafe',
        types: ['cafe'],
      });

      await expectApiError(
        service.hometownDetails({ providerPlaceId: 'ChIJ-poi' }),
        400,
        'INVALID_HOMETOWN',
      );
    });

    it('returns null from resolveHometownLabel when Google fails', async () => {
      const { service, client } = build();
      client.getHometownDetails.mockRejectedValue(
        new ApiError(503, 'GOOGLE_PLACES_UNAVAILABLE', 'Down'),
      );

      await expect(service.resolveHometownLabel('ChIJ-dn')).resolves.toBeNull();
    });
  });

  describe('nearby', () => {
    it('rejects out-of-range coordinates', async () => {
      const { service } = build();

      await expectApiError(
        service.nearby({ latitude: 95, longitude: 105 }),
        400,
        'INVALID_LOCATION',
      );
    });

    it('returns nearby POIs with distance and caches them without overwriting detailed cache', async () => {
      const { service, client, repository } = build();
      client.searchNearby.mockResolvedValue([
        {
          providerPlaceId: 'ChIJ-cafe',
          name: 'Cộng Cà Phê',
          address: 'Hà Nội',
          latitude: 21.0286,
          longitude: 105.8542,
          types: ['cafe'],
          photoResourceName: null,
          rating: 4.5,
          userRatingCount: 800,
        },
      ]);

      const result = await service.nearby({
        latitude: 21.0285,
        longitude: 105.8542,
      });

      expect(result.items).toHaveLength(1);
      expect(result.items[0]).toMatchObject({
        providerPlaceId: 'ChIJ-cafe',
        kind: 'poi',
      });
      expect(result.items[0].distanceMeters).toBeLessThan(30);
      expect(repository.upsertBasicPlace).toHaveBeenCalledTimes(1);
      expect(client.reverseGeocodeArea).not.toHaveBeenCalled();
    });

    it('falls back to reverse geocode area when no POI is within 150m', async () => {
      const { service, client, repository } = build();
      client.searchNearby.mockResolvedValue([]);
      client.reverseGeocodeArea.mockResolvedValue({
        providerPlaceId: 'ChIJ-area',
        name: 'Tam Đảo',
        address: 'Tam Đảo, Vĩnh Phúc',
        latitude: 21.456,
        longitude: 105.643,
        types: ['locality'],
      });

      const result = await service.nearby({
        latitude: 21.456,
        longitude: 105.643,
      });

      expect(result.items).toHaveLength(1);
      expect(result.items[0]).toMatchObject({
        providerPlaceId: 'ChIJ-area',
        name: 'Tam Đảo',
        kind: 'area',
      });
      expect(repository.upsertBasicPlace).toHaveBeenCalledTimes(1);
    });
  });

  describe('photo', () => {
    it('proxies the photo binary from cached resource name', async () => {
      const { service, client, repository } = build();
      repository.findValidPlace.mockResolvedValue(cachedPlace());
      client.fetchPhoto.mockResolvedValue({
        bytes: Buffer.from([1, 2, 3]),
        contentType: 'image/jpeg',
      });

      const photo = await service.photo('ChIJ-1');

      expect(client.getDetails).not.toHaveBeenCalled();
      expect(client.fetchPhoto).toHaveBeenCalledWith('places/ChIJ-1/photos/p1');
      expect(photo.contentType).toBe('image/jpeg');
    });

    it('answers 404 when a detailed cached place has no photo', async () => {
      const { service, repository } = build();
      repository.findValidPlace.mockResolvedValue(
        cachedPlace({ photoResourceName: null, isDetailed: true }),
      );

      await expectApiError(
        service.photo('ChIJ-1'),
        404,
        'GOOGLE_PLACE_PHOTO_NOT_FOUND',
      );
    });
  });

  describe('trending and activities', () => {
    it('returns trending places with attribution flag', async () => {
      const { service, repository } = build();
      repository.findTrending.mockResolvedValue([cachedPlace()]);

      const result = await service.trending(5, 'VN');

      expect(repository.findTrending).toHaveBeenCalledWith(5, 'VN');
      expect(result.requiresGoogleAttribution).toBe(true);
      expect(result.items[0].providerPlaceId).toBe('ChIJ-1');
    });

    it('returns the static place activities catalog', () => {
      const { service } = build();
      const result = service.activities();

      expect(result.version).toBe('1');
      expect(result.items.length).toBeGreaterThanOrEqual(10);
      expect(result.items[0]).toEqual({
        key: 'sightseeing',
        label: 'Sightseeing',
      });
    });
  });

  describe('suggestForTrip', () => {
    it('rejects anchorPlaceIds combined with dayId or invalid radius', async () => {
      const { service } = build();

      await expectApiError(
        service.suggestForTrip(trip(), [dayWithStop()], {
          anchorPlaceIds: 'stop-1',
          dayId: 'day-1',
        }),
        400,
        'VALIDATION_FAILED',
      );
      await expectApiError(
        service.suggestForTrip(trip(), [dayWithStop()], {
          radiusKm: 50,
        }),
        400,
        'VALIDATION_FAILED',
      );
    });

    it('returns 404 when an anchor stop is not in the trip', async () => {
      const { service } = build();

      await expectApiError(
        service.suggestForTrip(trip(), [dayWithStop()], {
          anchorPlaceIds: 'missing-stop',
        }),
        404,
        'TRIP_PLACE_NOT_FOUND',
      );
    });

    it('returns 422 when selected anchor stops have no coordinates', async () => {
      const { service } = build();

      await expectApiError(
        service.suggestForTrip(trip(), [dayWithStop(null, null)], {
          anchorPlaceIds: 'stop-1',
        }),
        422,
        'ANCHOR_LOCATION_REQUIRED',
      );
    });

    it('suggests nearby places around an anchor stop, excludes existing stops, and caches results', async () => {
      const { service, client, repository } = build();
      repository.findSuggestionCache.mockResolvedValue(null);
      client.searchNearby.mockResolvedValue([
        {
          providerPlaceId: 'ChIJ-existing',
          name: 'Hồ Hoàn Kiếm',
          address: 'Hà Nội',
          latitude: 21.0285,
          longitude: 105.8542,
          types: ['park'],
          photoResourceName: null,
          rating: 4.8,
          userRatingCount: 20000,
        },
        {
          providerPlaceId: 'ChIJ-new-1',
          name: 'Nhà Hát Lớn',
          address: '1 Tràng Tiền, Hà Nội',
          latitude: 21.0242,
          longitude: 105.8576,
          types: ['tourist_attraction'],
          photoResourceName: 'places/ChIJ-new-1/photos/p1',
          rating: 4.6,
          userRatingCount: 9000,
        },
      ]);

      const result = await service.suggestForTrip(trip(), [dayWithStop()], {
        anchorPlaceIds: 'stop-1',
        radiusKm: 3,
      });

      expect(repository.saveSuggestionCache).toHaveBeenCalledTimes(1);
      expect(result.items).toHaveLength(1);
      expect(result.items[0]).toMatchObject({
        providerPlaceId: 'ChIJ-new-1',
        name: 'Nhà Hát Lớn',
        reasons: ['distance'],
      });
      expect(result.requiresGoogleAttribution).toBe(true);
    });

    it('filters general suggestions to destination viewport and excludes existing stops', async () => {
      const { service, repository } = build();
      repository.findValidPlaces.mockResolvedValue([
        cachedPlace({
          providerPlaceId: 'ChIJ-hanoi',
          viewport: {
            southwestLatitude: 20.9,
            southwestLongitude: 105.7,
            northeastLatitude: 21.1,
            northeastLongitude: 105.95,
          },
        }),
      ]);
      repository.findTrending.mockResolvedValue([
        cachedPlace({
          providerPlaceId: 'ChIJ-1',
          latitude: 21.0277,
          longitude: 105.8355,
        }),
        cachedPlace({
          providerPlaceId: 'ChIJ-far',
          latitude: 10.77,
          longitude: 106.69,
        }),
      ]);

      const result = await service.suggestForTrip(trip(), [dayWithStop()], {});

      expect(result.items.map((item) => item.providerPlaceId)).toEqual([
        'ChIJ-1',
      ]);
      expect(result.items[0].reasons).toEqual(['popular']);
    });
  });
});
