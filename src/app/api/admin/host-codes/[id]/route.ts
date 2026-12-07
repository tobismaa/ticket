import { connection, NextResponse } from "next/server";
import {
  AccessConfigurationError,
  decryptHostAccessCode,
  hasAdminSession,
} from "@/lib/access-control";
import { FieldValue } from "firebase-admin/firestore";
import { FirebaseConfigurationError, getFirebaseDatabase } from "@/lib/firebase";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  await connection();
  try {
    if (!hasAdminSession(request)) {
      return NextResponse.json({ error: "Admin access is required." }, { status: 401 });
    }

    const { id } = await context.params;
    if (!/^[a-f0-9]{64}$/.test(id)) {
      return NextResponse.json({ error: "That host code is not valid." }, { status: 400 });
    }

    const snapshot = await getFirebaseDatabase().collection("hostAccessCodes").doc(id).get();
    if (!snapshot.exists) {
      return NextResponse.json({ error: "That host code could not be found." }, { status: 404 });
    }
    if (snapshot.get("revokedAt")) {
      return NextResponse.json({ error: "Revoked host codes cannot be revealed." }, { status: 410 });
    }
    const encryptedCode = snapshot.get("encryptedCode");
    if (typeof encryptedCode !== "string") {
      return NextResponse.json(
        { error: "This older host code cannot be recovered. Generate a replacement code." },
        { status: 409 },
      );
    }

    return NextResponse.json({ accessCode: decryptHostAccessCode(encryptedCode) });
  } catch (error) {
    if (error instanceof FirebaseConfigurationError || error instanceof AccessConfigurationError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    console.error("Could not reveal the host access code.", error);
    return NextResponse.json({ error: "Host access code could not be revealed." }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    if (!hasAdminSession(request)) {
      return NextResponse.json({ error: "Admin access is required." }, { status: 401 });
    }

    const { id } = await context.params;
    if (!/^[a-f0-9]{64}$/.test(id)) {
      return NextResponse.json({ error: "That host code is not valid." }, { status: 400 });
    }

    const reference = getFirebaseDatabase().collection("hostAccessCodes").doc(id);
    const snapshot = await reference.get();
    if (!snapshot.exists) {
      return NextResponse.json({ error: "That host code could not be found." }, { status: 404 });
    }
    if (!snapshot.get("revokedAt")) {
      await reference.update({
        revokedAt: new Date().toISOString(),
        encryptedCode: FieldValue.delete(),
      });
    }
    return NextResponse.json({ revoked: true });
  } catch (error) {
    if (error instanceof FirebaseConfigurationError || error instanceof AccessConfigurationError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    console.error("Could not revoke the host access code.", error);
    return NextResponse.json({ error: "Host access code could not be revoked." }, { status: 500 });
  }
}
