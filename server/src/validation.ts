import { HttpError } from './errors.js';

export type JsonRecord = Record<string, unknown>;

export function asRecord(value: unknown): JsonRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new HttpError(400, 'A JSON object is required.', 'invalid_body');
  }
  return value as JsonRecord;
}

export function readText(body: JsonRecord, key: string, options: { required?: boolean; max?: number } = {}): string {
  const { required = false, max = 10_000 } = options;
  const value = body[key];
  if (typeof value !== 'string') {
    if (!required && value == null) return '';
    throw new HttpError(400, `${key} must be a string.`, 'invalid_field');
  }
  const text = value.trim();
  if (required && !text) throw new HttpError(400, `${key} is required.`, 'invalid_field');
  if (text.length > max) throw new HttpError(400, `${key} is too long.`, 'invalid_field');
  return text;
}

export function readBoolean(body: JsonRecord, key: string, fallback = false): boolean {
  const value = body[key];
  if (value == null) return fallback;
  if (typeof value !== 'boolean') throw new HttpError(400, `${key} must be a boolean.`, 'invalid_field');
  return value;
}

export function readInteger(body: JsonRecord, key: string, fallback = 0): number {
  const value = body[key];
  if (value == null) return fallback;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < -100_000 || value > 100_000) {
    throw new HttpError(400, `${key} must be an integer.`, 'invalid_field');
  }
  return value;
}

export function readNullableUrl(body: JsonRecord, key: string): string | null {
  const text = readText(body, key, { max: 2_048 });
  if (!text) return null;
  let url: URL;
  try { url = new URL(text); } catch { throw new HttpError(400, `${key} must be a valid URL.`, 'invalid_field'); }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new HttpError(400, `${key} must use HTTP or HTTPS.`, 'invalid_field');
  }
  return url.toString();
}

export function readRequiredUrl(body: JsonRecord, key: string): string {
  const url = readNullableUrl(body, key);
  if (!url) throw new HttpError(400, `${key} is required.`, 'invalid_field');
  return url;
}

export function readHref(body: JsonRecord, key: string, fallback: string): string {
  const text = readText(body, key, { max: 2_048 }) || fallback;
  if (text.startsWith('#') || text.startsWith('/')) return text;
  let url: URL;
  try { url = new URL(text); } catch { throw new HttpError(400, `${key} must be a safe link.`, 'invalid_field'); }
  if (!['https:', 'http:', 'mailto:', 'tel:'].includes(url.protocol)) throw new HttpError(400, `${key} must be a safe link.`, 'invalid_field');
  return text;
}

export function readSlug(body: JsonRecord, key = 'slug'): string {
  const slug = readText(body, key, { required: true, max: 120 }).toLowerCase();
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    throw new HttpError(400, `${key} may contain lowercase letters, numbers, and single hyphens.`, 'invalid_field');
  }
  return slug;
}

export function readUuid(value: unknown, key = 'id'): string {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    throw new HttpError(400, `${key} must be a valid UUID.`, 'invalid_field');
  }
  return value;
}

export function readUuidArray(body: JsonRecord, key: string): string[] {
  const value = body[key];
  if (value == null) return [];
  if (!Array.isArray(value) || value.length > 100) throw new HttpError(400, `${key} must be an array of IDs.`, 'invalid_field');
  return [...new Set(value.map((item) => readUuid(item, key)))];
}

export function readStringArray(body: JsonRecord, key: string, maxItems = 40): string[] {
  const value = body[key];
  if (value == null) return [];
  if (!Array.isArray(value) || value.length > maxItems) throw new HttpError(400, `${key} must be an array of strings.`, 'invalid_field');
  return value.map((item) => {
    if (typeof item !== 'string' || !item.trim() || item.trim().length > 100) {
      throw new HttpError(400, `${key} contains an invalid value.`, 'invalid_field');
    }
    return item.trim();
  });
}

export function readNullableDate(body: JsonRecord, key: string): string | null {
  const value = body[key];
  if (value == null || value === '') return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new HttpError(400, `${key} must be a date in YYYY-MM-DD format.`, 'invalid_field');
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new HttpError(400, `${key} must be a valid calendar date.`, 'invalid_field');
  }
  return value;
}

export function normalizeEmail(value: unknown): string {
  if (typeof value !== 'string') throw new HttpError(400, 'email is required.', 'invalid_field');
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new HttpError(400, 'Enter a valid email address.', 'invalid_field');
  }
  return email;
}

export function readPage(value: unknown, fallback: number, max: number): number {
  if (value == null) return fallback;
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1 || number > max) throw new HttpError(400, 'Invalid pagination value.', 'invalid_pagination');
  return number;
}
