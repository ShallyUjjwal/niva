// Storage-layer errors. Every adapter failure is translated into one of these
// before it leaves the storage boundary, so routes never surface paths,
// bucket names, endpoints or SDK messages to clients.
export class StorageError extends Error {
  constructor(code, message, { cause } = {}) {
    super(message);
    this.name = 'StorageError';
    this.code = code;
    if (cause) this.cause = cause;
  }
}

export const STORAGE_CODES = {
  INVALID_KEY: 'INVALID_KEY',
  OBJECT_NOT_FOUND: 'OBJECT_NOT_FOUND',
  OBJECT_TOO_LARGE: 'OBJECT_TOO_LARGE',
  UPLOAD_FAILED: 'UPLOAD_FAILED',
  STORAGE_UNAVAILABLE: 'STORAGE_UNAVAILABLE',
  NOT_CONFIGURED: 'NOT_CONFIGURED',
};

export const notFound = (key) => new StorageError(STORAGE_CODES.OBJECT_NOT_FOUND, `Storage object not found: ${key}`);
export const invalidKey = (reason) => new StorageError(STORAGE_CODES.INVALID_KEY, `Invalid storage key: ${reason}`);
export const unavailable = (cause) => new StorageError(STORAGE_CODES.STORAGE_UNAVAILABLE, 'Storage is unavailable.', { cause });
