export type ApiErrorBody = {
  code: string;
  message: string;
  errors?: Record<string, string[]>;
  currentVersion?: number;
};

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly errors?: Record<string, string[]>,
    readonly currentVersion?: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  toBody(): ApiErrorBody {
    const body: ApiErrorBody = { code: this.code, message: this.message };
    if (this.errors) body.errors = this.errors;
    if (this.currentVersion !== undefined)
      body.currentVersion = this.currentVersion;
    return body;
  }
}
