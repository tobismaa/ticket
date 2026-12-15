import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { getFirebaseDatabase } from "@/lib/firebase";

export const ADMIN_COOKIE = "kingdom_admin";
export const HOST_COOKIE = "kingdom_host";
const ADMIN_SESSION_SECONDS = 12 * 60 * 60;
const HOST_SESSION_SECONDS = 7 * 24 * 60 * 60;

export type HostAccessScope = {
  label: string;
  tableRangeStart: number | null;
  tableRangeEnd: number | null;
};

export class AccessConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AccessConfigurationError";
  }
}

export function getAdminPassphrase() {
  const passphrase = process.env.ADMIN_PASSPHRASE;
  if (!passphrase || passphrase.length < 16) {
    throw new AccessConfigurationError(
      "Set ADMIN_PASSPHRASE to a passphrase of at least 16 characters in .env.local.",
    );
  }
  return passphrase;
}

function getSessionSecret() {
  const secret = process.env.APP_SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new AccessConfigurationError(
      "Set APP_SESSION_SECRET to a random secret of at least 32 characters in .env.local.",
    );
  }
  return secret;
}

function signature(scope: string, value: string) {
  return createHmac("sha256", getSessionSecret())
    .update(`${scope}:${value}`)
    .digest("hex");
}

function matches(left: string, right: string) {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

function readCookie(request: Request, name: string) {
  const cookie = request.headers.get("cookie");
  if (!cookie) return null;

  for (const part of cookie.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0 || part.slice(0, separator).trim() !== name) continue;
    return part.slice(separator + 1).trim();
  }
  return null;
}

export function createAdminSession() {
  const expiresAt = String(Date.now() + ADMIN_SESSION_SECONDS * 1000);
  return {
    value: `${expiresAt}.${signature("admin", expiresAt)}`,
    maxAge: ADMIN_SESSION_SECONDS,
  };
}

export function hasAdminSession(request: Request) {
  getAdminPassphrase();
  const value = readCookie(request, ADMIN_COOKIE);
  if (!value) return false;

  const [expiresAt, suppliedSignature, extra] = value.split(".");
  if (extra || !/^\d{13}$/.test(expiresAt) || !suppliedSignature) return false;
  if (Number(expiresAt) <= Date.now()) return false;
  return matches(signature("admin", expiresAt), suppliedSignature);
}

export function createHostSession(codeId: string) {
  const expiresAt = String(Date.now() + HOST_SESSION_SECONDS * 1000);
  return {
    value: `${codeId}.${expiresAt}.${signature("host", `${codeId}:${expiresAt}`)}`,
    maxAge: HOST_SESSION_SECONDS,
  };
}

export function readHostSessionCodeId(request: Request) {
  const value = readCookie(request, HOST_COOKIE);
  if (!value) return null;

  const [codeId, expiresAt, suppliedSignature, extra] = value.split(".");
  if (
    extra ||
    !/^[a-f0-9]{64}$/.test(codeId) ||
    !/^\d{13}$/.test(expiresAt) ||
    !suppliedSignature ||
    Number(expiresAt) <= Date.now()
  ) {
    return null;
  }
  return matches(
    signature("host", `${codeId}:${expiresAt}`),
    suppliedSignature,
  )
    ? codeId
    : null;
}

export function hashHostAccessCode(code: string) {
  return createHash("sha256").update(code).digest("hex");
}

function codeEncryptionKey(purpose: string) {
  return createHmac("sha256", getSessionSecret())
    .update(`kingdom-banquet:${purpose}:v1`)
    .digest();
}

function encryptCode(code: string, purpose: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", codeEncryptionKey(purpose), iv);
  const ciphertext = Buffer.concat([cipher.update(code, "utf8"), cipher.final()]);
  return [
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    ciphertext.toString("base64url"),
  ].join(".");
}

function decryptCode(encryptedCode: string, purpose: string, codeType: string) {
  const [ivValue, authTagValue, ciphertextValue, extra] = encryptedCode.split(".");
  if (!ivValue || !authTagValue || !ciphertextValue || extra) {
    throw new Error(`The stored ${codeType} is invalid.`);
  }

  const decipher = createDecipheriv(
    "aes-256-gcm",
    codeEncryptionKey(purpose),
    Buffer.from(ivValue, "base64url"),
  );
  decipher.setAuthTag(Buffer.from(authTagValue, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertextValue, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}

export function encryptHostAccessCode(code: string) {
  return encryptCode(code, "host-access-code-encryption");
}

export function decryptHostAccessCode(encryptedCode: string) {
  return decryptCode(encryptedCode, "host-access-code-encryption", "host access code");
}

export function encryptInvitationCode(code: string) {
  return encryptCode(code, "invitation-code-encryption");
}

export function decryptInvitationCode(encryptedCode: string) {
  return decryptCode(encryptedCode, "invitation-code-encryption", "invitation code");
}

export async function getActiveHostLabel(request: Request) {
  const activeHost = await getActiveHostAccessScope(request);
  return activeHost?.label ?? null;
}

export async function getActiveHostAccessScope(request: Request): Promise<HostAccessScope | null> {
  const codeId = readHostSessionCodeId(request);
  if (!codeId) return null;

  const snapshot = await getFirebaseDatabase()
    .collection("hostAccessCodes")
    .doc(codeId)
    .get();
  if (!snapshot.exists || snapshot.get("revokedAt")) return null;

  const label = snapshot.get("label");
  if (typeof label !== "string" || !label) {
    return null;
  }

  const tableRangeStart = snapshot.get("tableRangeStart");
  const tableRangeEnd = snapshot.get("tableRangeEnd");
  const normalizedStart =
    typeof tableRangeStart === "number" && Number.isInteger(tableRangeStart)
      ? tableRangeStart
      : null;
  const normalizedEnd =
    typeof tableRangeEnd === "number" && Number.isInteger(tableRangeEnd)
      ? tableRangeEnd
      : null;

  return {
    label,
    tableRangeStart: normalizedStart,
    tableRangeEnd: normalizedEnd,
  };
}

export function isTableInHostScope(
  tableNumber: number | null | undefined,
  hostScope: Pick<HostAccessScope, "tableRangeStart" | "tableRangeEnd">,
) {
  if (tableNumber === null || tableNumber === undefined || !Number.isInteger(tableNumber)) {
    return false;
  }

  if (hostScope.tableRangeStart === null || hostScope.tableRangeEnd === null) {
    return true;
  }

  return tableNumber >= hostScope.tableRangeStart && tableNumber <= hostScope.tableRangeEnd;
}

export function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict" as const,
    path: "/",
    maxAge,
  };
}

export function clearedCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict" as const,
    path: "/",
    maxAge: 0,
  };
}

