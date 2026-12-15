import { NextResponse } from "next/server";
import { FirebaseConfigurationError, getFirebaseDatabase } from "@/lib/firebase";
import { hashInvitationCode, normalizeInvitationCode } from "@/lib/invitation-codes";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function POST(request: Request) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Enter a valid five-character invitation code." }, { status: 400 });
  }

  if (!isRecord(payload)) {
    return NextResponse.json({ error: "Enter a valid five-character invitation code." }, { status: 400 });
  }

  const invitationCode = normalizeInvitationCode(payload.invitationCode);
  if (!invitationCode) {
    return NextResponse.json({ error: "Enter a valid five-character invitation code." }, { status: 400 });
  }

  try {
    const snapshot = await getFirebaseDatabase()
      .collection("invitationCodes")
      .doc(hashInvitationCode(invitationCode))
      .get();
    if (!snapshot.exists || snapshot.get("revokedAt") || snapshot.get("redeemedAt")) {
      return NextResponse.json(
        { error: "That invitation code is invalid or has already been used." },
        { status: 400 },
      );
    }

    const ticketType = snapshot.get("ticketType");
    const allocationType = snapshot.get("allocationType") ?? "regular";
    const tableNumber = snapshot.get("tableNumber");
    const invitedBy = snapshot.get("assignedTo");
    if (
      (ticketType !== "single" && ticketType !== "couple") ||
      (allocationType !== "vip" && allocationType !== "regular") ||
      typeof invitedBy !== "string" ||
      !invitedBy.trim()
      || (tableNumber !== undefined && tableNumber !== null && (typeof tableNumber !== "number" || !Number.isInteger(tableNumber)))
    ) {
      throw new Error("The invitation code data is invalid.");
    }
    return NextResponse.json({
      ticketType,
      allocationType,
      invitedBy: invitedBy.trim(),
      tableNumber: typeof tableNumber === "number" && Number.isInteger(tableNumber) ? tableNumber : null,
    });
  } catch (error) {
    if (error instanceof FirebaseConfigurationError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    console.error("Could not validate an invitation code.", error);
    return NextResponse.json({ error: "Invitation code could not be checked." }, { status: 500 });
  }
}
