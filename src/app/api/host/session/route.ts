import { connection, NextResponse } from "next/server";
import {
  AccessConfigurationError,
  clearedCookieOptions,
  cookieOptions,
  createHostSession,
  getActiveHostLabel,
  hashHostAccessCode,
  HOST_COOKIE,
} from "@/lib/access-control";
import { FirebaseConfigurationError, getFirebaseDatabase } from "@/lib/firebase";

export async function GET(request: Request) {
  await connection();
  try {
    const label = await getActiveHostLabel(request);
    if (label === null) {
      return NextResponse.json({ authorized: false }, { status: 401 });
    }
    return NextResponse.json({ authorized: true, label });
  } catch (error) {
    if (error instanceof FirebaseConfigurationError || error instanceof AccessConfigurationError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    console.error("Could not verify the host session.", error);
    return NextResponse.json({ error: "Host access could not be verified." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const payload: unknown = await request.json();
    if (
      typeof payload !== "object" ||
      payload === null ||
      !("accessCode" in payload) ||
      typeof payload.accessCode !== "string" ||
      !/^[A-Za-z0-9_-]{20,80}$/.test(payload.accessCode)
    ) {
      return NextResponse.json({ error: "Enter a valid host access code." }, { status: 400 });
    }

    const codeId = hashHostAccessCode(payload.accessCode);
    const codeSnapshot = await getFirebaseDatabase()
      .collection("hostAccessCodes")
      .doc(codeId)
      .get();
    if (!codeSnapshot.exists || codeSnapshot.get("revokedAt")) {
      return NextResponse.json({ error: "That host access code is not active." }, { status: 401 });
    }

    const session = createHostSession(codeId);
    const response = NextResponse.json({ authorized: true, label: codeSnapshot.get("label") });
    response.cookies.set(HOST_COOKIE, session.value, cookieOptions(session.maxAge));
    return response;
  } catch (error) {
    if (error instanceof FirebaseConfigurationError || error instanceof AccessConfigurationError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    if (error instanceof SyntaxError) {
      return NextResponse.json({ error: "Enter a valid host access code." }, { status: 400 });
    }
    console.error("Could not start the host session.", error);
    return NextResponse.json({ error: "Host access could not be started." }, { status: 500 });
  }
}

export async function DELETE() {
  const response = NextResponse.json({ authorized: false });
  response.cookies.set(HOST_COOKIE, "", clearedCookieOptions());
  return response;
}
