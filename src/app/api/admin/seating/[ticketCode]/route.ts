import { NextResponse } from "next/server";
import {
  AccessConfigurationError,
  hasAdminSession,
} from "@/lib/access-control";
import { FirebaseConfigurationError, getFirebaseDatabase, describeFirebaseAccessError } from "@/lib/firebase";
import {
  allocationForTable,
  parseSeatLabel,
  readSeatCounts,
} from "@/lib/seating";

class SeatingError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "SeatingError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ ticketCode: string }> },
) {
  try {
    if (!hasAdminSession(request)) {
      return NextResponse.json({ error: "Admin access is required." }, { status: 401 });
    }

    const { ticketCode } = await context.params;
    if (!/^[A-Za-z0-9_-]{16,128}$/.test(ticketCode)) {
      return NextResponse.json({ error: "That ticket is not valid." }, { status: 400 });
    }

    let payload: unknown;
    try {
      payload = await request.json();
    } catch {
      return NextResponse.json({ error: "Choose a seat for each guest." }, { status: 400 });
    }

    const seats =
      isRecord(payload) &&
      Array.isArray(payload.seatAssignments) &&
      payload.seatAssignments.every((seat) => typeof seat === "string")
        ? (payload.seatAssignments as string[])
        : null;
    if (!seats || seats.length < 1 || seats.length > 2) {
      return NextResponse.json({ error: "Choose a seat for each guest." }, { status: 400 });
    }

    const parsedSeats = seats.map(parseSeatLabel);
    if (parsedSeats.some((seat) => seat === null)) {
      return NextResponse.json({ error: "One of the chosen seats is not valid." }, { status: 400 });
    }
    const tableNumber = parsedSeats[0]!.tableNumber;
    if (parsedSeats.some((seat) => seat!.tableNumber !== tableNumber)) {
      return NextResponse.json({ error: "All guests on a ticket must sit at the same table." }, { status: 400 });
    }
    if (new Set(seats).size !== seats.length) {
      return NextResponse.json({ error: "Each guest needs a different seat." }, { status: 400 });
    }

    const firestore = getFirebaseDatabase();
    const bookingReference = firestore.collection("bookings").doc(ticketCode);
    const allocatorReference = firestore.collection("system").doc("tableAllocator");

    const result = await firestore.runTransaction(async (transaction) => {
      const [bookingSnapshot, allocatorSnapshot, tableSnapshot] = await Promise.all([
        transaction.get(bookingReference),
        transaction.get(allocatorReference),
        transaction.get(firestore.collection("bookings").where("tableNumber", "==", tableNumber)),
      ]);

      if (!bookingSnapshot.exists) {
        throw new SeatingError("That ticket could not be found.", 404);
      }
      const booking = bookingSnapshot.data() ?? {};
      const attendees = Array.isArray(booking.attendees) ? booking.attendees : [];
      if (attendees.length !== seats.length) {
        throw new SeatingError("Choose a seat for each guest on this ticket.", 400);
      }

      const newAllocation = allocationForTable(tableNumber);

      const occupiedSeats = new Set<string>();
      for (const other of tableSnapshot.docs) {
        if (other.id === ticketCode) continue;
        const existing = other.get("seatAssignments");
        if (Array.isArray(existing)) {
          existing.forEach((seat) => {
            if (typeof seat === "string") occupiedSeats.add(seat);
          });
        }
      }
      const takenSeat = seats.find((seat) => occupiedSeats.has(seat));
      if (takenSeat) {
        throw new SeatingError(`Seat ${takenSeat} is already taken.`, 409);
      }

      const previousTable = typeof booking.tableNumber === "number" ? booking.tableNumber : null;
      transaction.update(bookingReference, { tableNumber, seatAssignments: seats, allocationType: newAllocation });

      if (allocatorSnapshot.exists && allocatorSnapshot.get("version") === 2 && previousTable !== tableNumber) {
        const seatCounts = readSeatCounts(allocatorSnapshot.get("seatCounts"));
        if (previousTable !== null) {
          const previousKey = String(previousTable);
          seatCounts[previousKey] = Math.max(0, seatCounts[previousKey] - seats.length);
        }
        seatCounts[String(tableNumber)] += seats.length;
        transaction.set(allocatorReference, { version: 2, seatCounts }, { merge: true });
      }

      return { tableNumber, seatAssignments: seats, allocationType: newAllocation };
    });

    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof SeatingError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    const firebaseAccessError = describeFirebaseAccessError(error);
    if (firebaseAccessError) {
      return NextResponse.json({ error: firebaseAccessError }, { status: 503 });
    }
    if (error instanceof FirebaseConfigurationError || error instanceof AccessConfigurationError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    console.error("Could not change the seats.", error);
    return NextResponse.json({ error: "The seats could not be changed." }, { status: 500 });
  }
}
