import { createHash } from "node:crypto";

// Namespace UUID cố định cho LearnChemix STREAK_BONUS (RFC 4122 UUID v5)
const STREAK_BONUS_NAMESPACE = "6ba7b810-9dad-11d1-80b4-00c04fd430c8";

function uuidToBytes(uuid: string): Buffer {
  return Buffer.from(uuid.replace(/-/g, ""), "hex");
}

function bytesToUuid(bytes: Buffer): string {
  const hex = bytes.toString("hex");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20, 32),
  ].join("-");
}

/**
 * Sinh UUID v5 xác định từ (userId, dateKeyVN) cho STREAK_BONUS theo QD-05.
 */
export function makeStreakBonusSourceId(
  userId: string,
  vietnamDateKey: string,
): string {
  const name = `learnchemix:streak-bonus:${userId}:${vietnamDateKey}`;
  const hash = createHash("sha1")
    .update(uuidToBytes(STREAK_BONUS_NAMESPACE))
    .update(name, "utf8")
    .digest();

  const bytes = Buffer.from(hash.subarray(0, 16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x50; // version 5
  bytes[8] = (bytes[8]! & 0x3f) | 0x80; // variant RFC 4122
  return bytesToUuid(bytes);
}
