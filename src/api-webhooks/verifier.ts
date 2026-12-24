import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * WEBHOOK-1: constant-time HMAC-SHA256 signature verification.
 */
export function signWebhookPayload(secret: string, rawBody: string): string {
  return createHmac("sha256", secret).update(rawBody).digest("hex");
}

export function verifyWebhookSignature(
  secret: string,
  rawBody: string,
  providedHex: string,
): boolean {
  const expected = Buffer.from(signWebhookPayload(secret, rawBody), "hex");
  const actual = Buffer.from(providedHex.trim(), "hex");
  if (expected.length !== actual.length) return false;
  return timingSafeEqual(expected, actual);
}
