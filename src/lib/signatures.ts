import { z } from "zod";

const PNG_DATA_URL_PREFIX = "data:image/png;base64,";
const MAX_SIGNATURE_LENGTH = 100_000;
const BASE64_BODY_RE = /^[A-Za-z0-9+/=]+$/;

export function isValidSignatureDataUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  if (value.length === 0 || value.length > MAX_SIGNATURE_LENGTH) return false;
  if (!value.startsWith(PNG_DATA_URL_PREFIX)) return false;
  const body = value.slice(PNG_DATA_URL_PREFIX.length);
  return body.length > 0 && BASE64_BODY_RE.test(body);
}

export const optionalSignatureSchema = z
  .string()
  .trim()
  .refine(
    (value) => value === "" || isValidSignatureDataUrl(value),
    "Signature must be a valid PNG image under 100 KB.",
  )
  .optional()
  .transform((value) => (value && value.length > 0 ? value : null));
