import type { ErrorRequestHandler } from 'express';

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Sends errors as { error } JSON: clear messages for expected ones, a generic one (and a log line) otherwise. */
export const handleErrors: ErrorRequestHandler = (err, _req, res, _next) => {
  const status =
    err instanceof HttpError
      ? err.status
      : err?.type === 'entity.parse.failed'
        ? 400
        : err?.type === 'entity.too.large'
          ? 413
          : 500;
  if (status === 500) console.error(err);
  const message = status === 500 ? 'Something went wrong on the server' : status === 413 && !(err instanceof HttpError) ? 'The file is too large' : err.message;
  res.status(status).json({ error: message });
};
