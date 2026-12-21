class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

function cleanText(val, maxLen = 160) {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function parsePositiveInt(raw, label = 'identifier') {
  const num = Number(raw);
  if (!Number.isInteger(num) || num <= 0) {
    throw new HttpError(400, `Invalid ${label}`);
  }
  return num;
}

module.exports = {
  HttpError,
  cleanText,
  parsePositiveInt,
};
