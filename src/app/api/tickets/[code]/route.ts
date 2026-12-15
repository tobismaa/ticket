import { connection, NextResponse } from "next/server";
import {
  AccessConfigurationError,
  getActiveHostAccessScope,
  isTableInHostScope,
} from "@/lib/access-control";
import { FirebaseConfigurationError, getFirebaseDatabase } from "@/lib/firebase";

type BookingDocument = {
  ticketCode: string;
  ticketType: "single" | "couple";
  allocationType?: "vip" | "regular";
  tableNumber: number;
  seatAssignments?: string[];
  createdAt: string;
  checkedInAt: string | null;
  attendees: Array<{ name: string; gender: string }>;
};

async function findBooking(code: string) {
  const firestore = getFirebaseDatabase();
  const snapshot = await firestore.collection("bookings").doc(code).get();
  if (!snapshot.exists) {
    return null;
  }

  return normalizeBooking(snapshot.data() as BookingDocument);
}

function normalizeBooking(booking: BookingDocument): BookingDocument {
  return {
    ...booking,
    allocationType: booking.allocationType === "vip" ? "vip" : "regular",
    seatAssignments: Array.isArray(booking.seatAssignments)
      ? booking.seatAssignments.filter((seat) => typeof seat === "string")
      : [],
  };
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ code: string }> },
) {
  await connection();
  const { code } = await context.params;
  if (!/^[\w-]{30,40}$/.test(code)) {
    return NextResponse.json({ error: "This ticket code is not valid." }, { status: 400 });
  }

  let hostScope: Awaited<ReturnType<typeof getActiveHostAccessScope>> = null;
  try {
    hostScope = await getActiveHostAccessScope(_request);
    if (hostScope === null) {
      return NextResponse.json({ error: "Enter an active host access code to continue." }, { status: 401 });
    }
  } catch (error) {
    if (error instanceof FirebaseConfigurationError || error instanceof AccessConfigurationError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    console.error("Could not verify host access for ticket lookup.", error);
    return NextResponse.json({ error: "Host access could not be verified." }, { status: 500 });
  }

  try {
    if (hostScope === null) {
      return NextResponse.json({ error: "Enter an active host access code to continue." }, { status: 401 });
    }
    const booking = await findBooking(code);
    if (!booking) {
      return NextResponse.json({ error: "No reservation matches this ticket." }, { status: 404 });
    }
    if (!isTableInHostScope(booking.tableNumber, hostScope)) {
      return NextResponse.json({ error: "This reservation is outside your assigned table range." }, { status: 403 });
    }

    return NextResponse.json(booking);
  } catch (error) {
    if (error instanceof FirebaseConfigurationError || error instanceof AccessConfigurationError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    console.error("Could not look up the reservation.", error);
    return NextResponse.json(
      { error: "Ticket lookup failed. Please try again." },
      { status: 500 },
    );
  }
}

export async function POST(
  _request: Request,
  context: { params: Promise<{ code: string }> },
) {
  const { code } = await context.params;
  if (!/^[\w-]{30,40}$/.test(code)) {
    return NextResponse.json({ error: "This ticket code is not valid." }, { status: 400 });
  }

  let hostScope: Awaited<ReturnType<typeof getActiveHostAccessScope>> = null;
  try {
    hostScope = await getActiveHostAccessScope(_request);
    if (hostScope === null) {
      return NextResponse.json({ error: "Enter an active host access code to continue." }, { status: 401 });
    }
  } catch (error) {
    if (error instanceof FirebaseConfigurationError || error instanceof AccessConfigurationError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    console.error("Could not verify host access for ticket check-in.", error);
    return NextResponse.json({ error: "Host access could not be verified." }, { status: 500 });
  }

  try {
    if (hostScope === null) {
      return NextResponse.json({ error: "Enter an active host access code to continue." }, { status: 401 });
    }
    const firestore = getFirebaseDatabase();
    const bookingReference = firestore.collection("bookings").doc(code);

    const result = await firestore.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(bookingReference);
      if (!snapshot.exists) {
        return { booking: null, alreadyCheckedIn: false };
      }

      const currentBooking = normalizeBooking(snapshot.data() as BookingDocument);
      if (!isTableInHostScope(currentBooking.tableNumber, hostScope)) {
        throw new Error("This reservation is outside your assigned table range.");
      }
      if (currentBooking.checkedInAt) {
        return { booking: currentBooking, alreadyCheckedIn: true };
      }

      const checkedInAt = new Date().toISOString();
      transaction.update(bookingReference, { checkedInAt });
      return {
        booking: { ...currentBooking, checkedInAt },
        alreadyCheckedIn: false,
      };
    });

    if (!result.booking) {
      return NextResponse.json({ error: "No reservation matches this ticket." }, { status: 404 });
    }

    return NextResponse.json({
      ...result.booking,
      alreadyCheckedIn: result.alreadyCheckedIn,
    });
  } catch (error) {
    if (error instanceof Error && error.message === "This reservation is outside your assigned table range.") {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    if (error instanceof FirebaseConfigurationError || error instanceof AccessConfigurationError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    console.error("Could not check in the reservation.", error);
    return NextResponse.json(
      { error: "Check-in could not be completed. Please try again." },
      { status: 500 },
    );
  }
}
