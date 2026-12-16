import { ArgumentsHost, HttpException, HttpStatus } from '@nestjs/common';
import { ApiError } from './api-error';
import { ApiErrorFilter } from './api-error.filter';

const makeHost = () => {
  const json = jest.fn();
  const status = jest.fn().mockReturnValue({ json });
  const host = {
    switchToHttp: () => ({
      getResponse: () => ({ status }),
    }),
  } as unknown as ArgumentsHost;
  return { host, status, json };
};

describe('ApiErrorFilter', () => {
  const filter = new ApiErrorFilter();

  it('maps Mongo duplicate key error (E11000) to 409 DUPLICATE_KEY', () => {
    const { host, status, json } = makeHost();
    const mongoError = Object.assign(new Error('E11000 duplicate key error'), {
      name: 'MongoServerError',
      code: 11000,
    });

    filter.catch(mongoError, host);

    expect(status).toHaveBeenCalledWith(HttpStatus.CONFLICT);
    expect(json).toHaveBeenCalledWith({
      code: 'DUPLICATE_KEY',
      message: 'A resource with the same unique key already exists.',
    });
  });

  it('maps wrapped E11000 cause to 409 DUPLICATE_KEY', () => {
    const { host, status, json } = makeHost();
    const wrapped = { cause: { code: 11000 } };

    filter.catch(wrapped, host);

    expect(status).toHaveBeenCalledWith(HttpStatus.CONFLICT);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'DUPLICATE_KEY' }),
    );
  });

  it('preserves ApiError fields including currentVersion', () => {
    const { host, status, json } = makeHost();
    filter.catch(
      new ApiError(409, 'TRIP_VERSION_CONFLICT', 'Conflict', undefined, 7),
      host,
    );

    expect(status).toHaveBeenCalledWith(409);
    expect(json).toHaveBeenCalledWith({
      code: 'TRIP_VERSION_CONFLICT',
      message: 'Conflict',
      currentVersion: 7,
    });
  });

  it('maps HttpException 429 to RATE_LIMITED', () => {
    const { host, status, json } = makeHost();
    filter.catch(
      new HttpException('Too many requests', HttpStatus.TOO_MANY_REQUESTS),
      host,
    );

    expect(status).toHaveBeenCalledWith(429);
    expect(json).toHaveBeenCalledWith({
      code: 'RATE_LIMITED',
      message: 'Too many requests',
    });
  });
});
