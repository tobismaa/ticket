import { connection, NextResponse } from "next/server";
import {
  AccessConfigurationError,
  decryptInvitationCode,
  hasAdminSession,
} from "@/lib/access-control";
import { FirebaseConfigurationError, getFirebaseDatabase } from "@/lib/firebase";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function POST(request: Request) {
  await connection();
  try {
    if (!hasAdminSession(request)) {
      return NextResponse.json({ error: "Admin access is required." }, { status: 401 });
    }

    let payload: unknown;
    try {
      payload = await request.json();
    } catch {
      return NextResponse.json({ error: "Choose a code holder to view allocated tickets." }, { status: 400 });
    }

    if (!isRecord(payload) || typeof payload.assignedTo !== "string") {
      return NextResponse.json({ error: "Choose a code holder to view allocated tickets." }, { status: 400 });
    }

    const assignedTo = payload.assignedTo.trim();
    if (!assignedTo || assignedTo.length > 60) {
      return NextResponse.json({ error: "That code holder is not valid." }, { status: 400 });
    }

    const snapshot = await getFirebaseDatabase()
      .collection("invitationCodes")
      .where("assignedTo", "==", assignedTo)
      .get();
    const codes = snapshot.docs.map((document) => {
      const data = document.data();
      if (
        typeof data.assignedTo !== "string" ||
        (data.ticketType !== "single" && data.ticketType !== "couple") ||
        (data.allocationType !== undefined &&
          data.allocationType !== "vip" &&
          data.allocationType !== "regular")
      ) {
        throw new Error("An invitation code record is invalid.");
      }

      const redeemedAt = typeof data.redeemedAt === "string" ? data.redeemedAt : null;
      const revokedAt = typeof data.revokedAt === "string" ? data.revokedAt : null;
      let code: string | null = null;
      if (!revokedAt) {
        if (typeof data.encryptedCode !== "string") {
          throw new Error("An invitation code cannot be recovered.");
        }
        code = decryptInvitationCode(data.encryptedCode);
      }

      return {
        id: document.id,
        assignedTo: data.assignedTo,
        ticketType: data.ticketType,
        allocationType: data.allocationType === "vip" ? "vip" : "regular",
        tableNumber: typeof data.tableNumber === "number" && Number.isInteger(data.tableNumber) ? data.tableNumber : null,
        createdAt: typeof data.createdAt === "string" ? data.createdAt : "",
        redeemedAt,
        bookingId: typeof data.bookingId === "string" ? data.bookingId : null,
        revokedAt,
        code,
      };
    });

    codes.sort((left, right) => right.createdAt.localeCompare(left.createdAt));
    return NextResponse.json({ codes });
  } catch (error) {
    if (error instanceof FirebaseConfigurationError || error instanceof AccessConfigurationError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    console.error("Could not load allocated invitation codes.", error);
    return NextResponse.json({ error: "Allocated invitation codes could not be loaded." }, { status: 500 });
  }
}
