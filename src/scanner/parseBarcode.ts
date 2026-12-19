/**
 * Turns a scanned code (EAN-13, EAN-8, UPC-A, QR, DataMatrix) into a GTIN that can be
 * looked up from product databases. Supports GS1 Digital Link URLs
 * (https://example.com/01/06412345678906), GS1 element strings "(01)06412345678906"
 * and raw GS1 DataMatrix / QR payloads ("]d2010641234567890617...").
 */

export type ParsedCode =
  | { kind: 'gtin'; gtin: string; source: 'linear' | 'digital-link' | 'element-string' }
  | { kind: 'unsupported'; reason: 'not-a-product-code' | 'invalid-check-digit'; raw: string };

/** GS1 mod-10 check digit validation for GTIN-8/12/13/14. */
export function isValidGtin(code: string): boolean {
  if (!/^\d{8}$|^\d{12,14}$/.test(code)) return false;
  const digits = [...code].map(Number);
  const check = digits.pop()!;
  let sum = 0;
  // Weights 3,1,3,1… from the right (excluding the check digit).
  for (let i = digits.length - 1, w = 3; i >= 0; i--, w = w === 3 ? 1 : 3) sum += digits[i] * w;
  return (10 - (sum % 10)) % 10 === check;
}

/**
 * Normalise to the shortest common form used by Open Food Facts:
 * GTIN-14 with leading 0 -> GTIN-13, keep EAN-8, UPC-A (12) as-is.
 */
export function normalizeGtin(code: string): string {
  let c = code;
  while (c.length > 13 && c.startsWith('0')) c = c.slice(1);
  return c;
}

const SYMBOLOGY_PREFIX = /^\](d2|Q3|C1|e0)/;
const GS = '\u001d';

function fromDigitalLink(data: string): string | null {
  let url: URL;
  try {
    url = new URL(data.trim());
  } catch {
    return null;
  }
  if (!/^https?:$/.test(url.protocol)) return null;
  const segments = decodeURIComponent(url.pathname).split('/').filter(Boolean);
  // Primary key, GS1 Application Identifier "01" (GTIN) – may appear after a custom path prefix.
  for (let i = 0; i < segments.length - 1; i++) {
    if ((segments[i] === '01' || segments[i] === 'gtin') && /^\d{8,14}$/.test(segments[i + 1])) {
      return segments[i + 1];
    }
  }
  const q = url.searchParams.get('01') ?? url.searchParams.get('gtin');
  if (q && /^\d{8,14}$/.test(q)) return q;
  return null;
}

function fromElementString(data: string): string | null {
  const s = data.trim().replace(SYMBOLOGY_PREFIX, '');
  const paren = /\(01\)\s*(\d{14})/.exec(s);
  if (paren) return paren[1];
  // Raw element string: starts with Application Identifier 01 + 14 digits, then other identifiers or GS.
  const raw = new RegExp(`^${GS}?01(\\d{14})(?:${GS}|\\d|$)`).exec(s);
  return raw ? raw[1] : null;
}

/** `type` is accepted for logging/analytics; the payload alone decides how to parse. */
export function parseScannedCode(_type: string, data: string): ParsedCode {
  const raw = data ?? '';
  let candidate: string | null = null;
  let source: 'linear' | 'digital-link' | 'element-string' = 'linear';

  const plain = raw.trim();
  if (/^\d{8}$|^\d{12,14}$/.test(plain)) {
    candidate = plain;
    source = 'linear';
  } else if ((candidate = fromDigitalLink(plain))) {
    source = 'digital-link';
  } else if ((candidate = fromElementString(raw))) {
    source = 'element-string';
  }

  if (!candidate) return { kind: 'unsupported', reason: 'not-a-product-code', raw };
  if (!isValidGtin(candidate)) return { kind: 'unsupported', reason: 'invalid-check-digit', raw };
  return { kind: 'gtin', gtin: normalizeGtin(candidate), source };
}

export const SUPPORTED_BARCODE_TYPES = ['ean13', 'ean8', 'upc_a', 'qr', 'datamatrix'] as const;
