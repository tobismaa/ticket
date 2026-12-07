import { createHash, randomBytes } from "node:crypto";

const INVITATION_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const INVITATION_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{5}$/;

export type InvitationTicketType = "single" | "couple";
export type InvitationAllocationType = "vip" | "regular";

export function generateInvitationCode() {
  const bytes = randomBytes(5);
  return Array.from(bytes, (byte) => INVITATION_CODE_ALPHABET[byte % INVITATION_CODE_ALPHABET.length]).join("");
}

export function normalizeInvitationCode(value: unknown) {
  if (typeof value !== "string") return null;
  const code = value.trim().toUpperCase();
  return INVITATION_CODE_PATTERN.test(code) ? code : null;
}

export function hashInvitationCode(code: string) {
  return createHash("sha256").update(code).digest("hex");
}
