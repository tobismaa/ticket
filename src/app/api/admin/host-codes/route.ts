import { randomBytes } from "node:crypto";
import { connection, NextResponse } from "next/server";
import {
  AccessConfigurationError,
  encryptHostAccessCode,
  hasAdminSession,
  hashHostAccessCode,
} from "@/lib/access-control";
import { FirebaseConfigurationError, getFirebaseDatabase, describeFirebaseAccessError } from "@/lib/firebase";

export async function GET(request: Request) {
  await connection();
  try {
    if (!hasAdminSession(request)) {
      return NextResponse.json({ error: "Admin access is required." }, { status: 401 });
    }

    const snapshot = await getFirebaseDatabase().collection("hostAccessCodes").get();
    const codes = snapshot.docs
      .map((document) => {
        const data = document.data();
        return {
          id: document.id,
          label: typeof data.label === "string" ? data.label : "Host",
          createdAt: typeof data.createdAt === "string" ? data.createdAt : "",
          revokedAt: typeof data.revokedAt === "string" ? data.revokedAt : null,
        };
      })
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
    return NextResponse.json({ codes });
  } catch (error) {
    const firebaseAccessError = describeFirebaseAccessError(error);
    if (firebaseAccessError) {
      return NextResponse.json({ error: firebaseAccessError }, { status: 503 });
    }
    if (error instanceof FirebaseConfigurationError || error instanceof AccessConfigurationError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    console.error("Could not load host access codes.", error);
    return NextResponse.json({ error: "Host access codes could not be loaded." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    if (!hasAdminSession(request)) {
      return NextResponse.json({ error: "Admin access is required." }, { status: 401 });
    }

    const payload: unknown = await request.json();
    if (
      typeof payload !== "object" ||
      payload === null ||
      !("label" in payload) ||
      typeof payload.label !== "string"
    ) {
      return NextResponse.json({ error: "Enter a name for this host code." }, { status: 400 });
    }
    const label = payload.label.trim();
    if (!label || label.length > 60) {
      return NextResponse.json(
        { error: "The host name must be between 1 and 60 characters." },
        { status: 400 },
      );
    }

    const accessCode = randomBytes(24).toString("base64url");
    const createdAt = new Date().toISOString();
    const firestore = getFirebaseDatabase();
    await firestore.collection("hostAccessCodes").doc(hashHostAccessCode(accessCode)).create({
      label,
      createdAt,
      revokedAt: null,
      encryptedCode: encryptHostAccessCode(accessCode),
    });

    return NextResponse.json({ accessCode, label, createdAt }, { status: 201 });
  } catch (error) {
    const firebaseAccessError = describeFirebaseAccessError(error);
    if (firebaseAccessError) {
      return NextResponse.json({ error: firebaseAccessError }, { status: 503 });
    }
    if (error instanceof FirebaseConfigurationError || error instanceof AccessConfigurationError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    if (error instanceof SyntaxError) {
      return NextResponse.json({ error: "Enter a name for this host code." }, { status: 400 });
    }
    console.error("Could not create a host access code.", error);
    return NextResponse.json({ error: "Host access code could not be created." }, { status: 500 });
  }
}
