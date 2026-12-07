import { connection, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import {
  AccessConfigurationError,
  ADMIN_COOKIE,
  clearedCookieOptions,
  cookieOptions,
  createAdminSession,
  getAdminPassphrase,
  hasAdminSession,
} from "@/lib/access-control";

function safeEqual(left: string, right: string) {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

export async function GET(request: Request) {
  await connection();
  try {
    return NextResponse.json({ authorized: hasAdminSession(request) });
  } catch (error) {
    if (error instanceof AccessConfigurationError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    console.error("Could not verify the admin session.", error);
    return NextResponse.json({ error: "Admin access could not be verified." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const configuredPassphrase = getAdminPassphrase();
    const payload: unknown = await request.json();
    if (
      typeof payload !== "object" ||
      payload === null ||
      !("passphrase" in payload) ||
      typeof payload.passphrase !== "string" ||
      !safeEqual(payload.passphrase, configuredPassphrase)
    ) {
      return NextResponse.json({ error: "That passphrase is not correct." }, { status: 401 });
    }

    const session = createAdminSession();
    const response = NextResponse.json({ authorized: true });
    response.cookies.set(ADMIN_COOKIE, session.value, cookieOptions(session.maxAge));
    return response;
  } catch (error) {
    if (error instanceof AccessConfigurationError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    if (error instanceof SyntaxError) {
      return NextResponse.json({ error: "Enter the admin passphrase and try again." }, { status: 400 });
    }
    console.error("Could not create the admin session.", error);
    return NextResponse.json({ error: "Admin access could not be started." }, { status: 500 });
  }
}

export async function DELETE() {
  const response = NextResponse.json({ authorized: false });
  response.cookies.set(ADMIN_COOKIE, "", clearedCookieOptions());
  return response;
}
