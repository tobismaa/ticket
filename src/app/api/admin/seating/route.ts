import { connection, NextResponse } from "next/server";
import { AccessConfigurationError, hasAdminSession } from "@/lib/access-control";
import { FirebaseConfigurationError, getFirebaseDatabase, describeFirebaseAccessError } from "@/lib/firebase";
import { SEAT_LETTERS, TABLE_NUMBERS, VIP_TABLES } from "@/lib/seating";

export async function GET(request: Request) {
  await connection();
  try {
    if (!hasAdminSession(request)) {
      return NextResponse.json({ error: "Admin access is required." }, { status: 401 });
    }

    const snapshot = await getFirebaseDatabase().collection("bookings").get();
    const occupiedSeats = new Set<string>();

    const bookings = snapshot.docs.map((document) => {
      const data = document.data();
      const seatAssignments = Array.isArray(data.seatAssignments)
        ? data.seatAssignments.filter((seat: unknown): seat is string => typeof seat === "string")
        : [];
      seatAssignments.forEach((seat: string) => occupiedSeats.add(seat));

      return {
        id: document.id,
        guests: Array.isArray(data.attendees)
          ? data.attendees.map((attendee: { name?: unknown }) =>
              typeof attendee?.name === "string" ? attendee.name : "",
            )
          : [],
        invitationHolder: typeof data.invitationHolder === "string" ? data.invitationHolder : "",
        phone: typeof data.phone === "string" ? data.phone : "",
        ticketType: data.ticketType === "couple" ? "couple" : "single",
        allocationType: data.allocationType === "vip" ? "vip" : "regular",
        tableNumber: typeof data.tableNumber === "number" ? data.tableNumber : null,
        seatAssignments,
        checkedInAt: typeof data.checkedInAt === "string" ? data.checkedInAt : null,
        createdAt: typeof data.createdAt === "string" ? data.createdAt : "",
      };
    });
    bookings.sort((left, right) => right.createdAt.localeCompare(left.createdAt));

    const tables = TABLE_NUMBERS.map((tableNumber) => ({
      tableNumber,
      allocationType: VIP_TABLES.includes(tableNumber) ? "vip" : "regular",
      freeSeats: Array.from(SEAT_LETTERS, (letter) => `${tableNumber}${letter}`).filter(
        (seat) => !occupiedSeats.has(seat),
      ),
    }));

    return NextResponse.json({ bookings, tables });
  } catch (error) {
    const firebaseAccessError = describeFirebaseAccessError(error);
    if (firebaseAccessError) {
      return NextResponse.json({ error: firebaseAccessError }, { status: 503 });
    }
    if (error instanceof FirebaseConfigurationError || error instanceof AccessConfigurationError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    console.error("Could not load seating.", error);
    return NextResponse.json({ error: "Seating could not be loaded." }, { status: 500 });
  }
}
