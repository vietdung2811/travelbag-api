import { ConfigService } from '@nestjs/config';
import { ApiError } from '../../common/errors/api-error';
import { GooglePlacesClient } from './google-places.client';

const createClient = (apiKey: string): GooglePlacesClient => {
  const config = {
    getOrThrow: () => ({
      apiKey,
      regionCode: 'VN',
      languageCode: 'vi',
    }),
  } as unknown as ConfigService;

  return new GooglePlacesClient(config);
};

const expectApiError = (
  promise: Promise<unknown>,
  status: number,
  code: string,
) => expect(promise).rejects.toMatchObject<Partial<ApiError>>({ status, code });

describe('GooglePlacesClient', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('answers 503 GOOGLE_PLACES_UNAVAILABLE when the API key is missing', async () => {
    const client = createClient('');

    expect(client.enabled).toBe(false);
    await expectApiError(
      client.autocomplete({ input: 'Hà Nội' }),
      503,
      'GOOGLE_PLACES_UNAVAILABLE',
    );
    await expectApiError(
      client.getDetails('ChIJ-1'),
      503,
      'GOOGLE_PLACES_UNAVAILABLE',
    );
  });

  it('sends the API key in headers and extracts country metadata on details', async () => {
    const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: () =>
        Promise.resolve({
          id: 'ChIJ-1',
          displayName: { text: 'Hồ Gươm' },
          formattedAddress: 'Hoàn Kiếm, Hà Nội',
          location: { latitude: 21.0285, longitude: 105.8542 },
          types: ['park'],
          photos: [{ name: 'places/ChIJ-1/photos/abc' }],
          rating: 4.8,
          userRatingCount: 15000,
          addressComponents: [
            { shortText: 'vn', longText: 'Vietnam', types: ['country'] },
          ],
        }),
    } as unknown as Response);

    const client = createClient('secret-google-key');
    const result = await client.getDetails('ChIJ-1');

    const [url, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/places/ChIJ-1');
    expect((init.headers as Record<string, string>)['X-Goog-Api-Key']).toBe(
      'secret-google-key',
    );
    expect(result).toMatchObject({
      providerPlaceId: 'ChIJ-1',
      name: 'Hồ Gươm',
      countryCode: 'VN',
      countryName: 'Vietnam',
      photoResourceName: 'places/ChIJ-1/photos/abc',
    });
  });

  it('maps Google 404 and 429 responses to domain ApiErrors', async () => {
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce({ ok: false, status: 404 } as Response)
      .mockResolvedValueOnce({ ok: false, status: 429 } as Response);

    const client = createClient('secret-google-key');

    await expectApiError(
      client.getDetails('missing'),
      404,
      'GOOGLE_PLACE_NOT_FOUND',
    );
    await expectApiError(
      client.autocomplete({ input: 'Đà Lạt' }),
      429,
      'PLACE_SEARCH_RATE_LIMITED',
    );
  });
});
