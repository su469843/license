export class HttpError extends Error {
  constructor(status, code, message, detail = null) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
    this.detail = detail;
  }
}

export function assert(condition, status, code, message, detail = null) {
  if (!condition) {
    throw new HttpError(status, code, message, detail);
  }
}

export function notFound(message = '内容不存在') {
  return new HttpError(404, 'NOT_FOUND', message);
}

export function badRequest(message, code = 'BAD_REQUEST', detail = null) {
  return new HttpError(400, code, message, detail);
}