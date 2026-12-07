import { connection, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import {
  AccessConfigurationError,
  decryptInvitationCode,
  hasAdminSession,
} from "@/lib/access-control";
import { FirebaseConfigurationError, getFirebaseDatabase } from "@/lib/firebase";

class RedeemedInvitationError extends Error {}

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
      return NextResponse.json({ error: "That invitation code is not valid." }, { status: 400 });
    }

    const snapshot = await getFirebaseDatabase().collection("invitationCodes").doc(id).get();
    if (!snapshot.exists) {
      return NextResponse.json({ error: "That invitation code could not be found." }, { status: 404 });
    }
    if (snapshot.get("revokedAt")) {
      return NextResponse.json({ error: "Revoked invitation codes cannot be revealed." }, { status: 410 });
    }
    if (snapshot.get("redeemedAt")) {
      return NextResponse.json({ error: "Redeemed invitation codes cannot be revealed." }, { status: 410 });
    }

    const encryptedCode = snapshot.get("encryptedCode");
    if (typeof encryptedCode !== "string") {
      return NextResponse.json(
        { error: "This invitation code cannot be recovered. Generate a replacement code." },
        { status: 409 },
      );
    }
    return NextResponse.json({ code: decryptInvitationCode(encryptedCode) });
  } catch (error) {
    if (error instanceof FirebaseConfigurationError || error instanceof AccessConfigurationError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    console.error("Could not reveal the invitation code.", error);
    return NextResponse.json({ error: "Invitation code could not be revealed." }, { status: 500 });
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
      return NextResponse.json({ error: "That invitation code is not valid." }, { status: 400 });
    }

    const firestore = getFirebaseDatabase();
    const reference = firestore.collection("invitationCodes").doc(id);
    const result = await firestore.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(reference);
      if (!snapshot.exists) return "missing";
      if (snapshot.get("redeemedAt")) throw new RedeemedInvitationError();
      if (!snapshot.get("revokedAt")) {
        transaction.update(reference, {
          revokedAt: new Date().toISOString(),
          encryptedCode: FieldValue.delete(),
        });
      }
      return "revoked";
    });

    if (result === "missing") {
      return NextResponse.json({ error: "That invitation code could not be found." }, { status: 404 });
    }
    return NextResponse.json({ revoked: true });
  } catch (error) {
    if (error instanceof RedeemedInvitationError) {
      return NextResponse.json({ error: "A redeemed invitation code cannot be revoked." }, { status: 409 });
    }
    if (error instanceof FirebaseConfigurationError || error instanceof AccessConfigurationError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    console.error("Could not revoke the invitation code.", error);
    return NextResponse.json({ error: "Invitation code could not be revoked." }, { status: 500 });
  }
}
