import { connection, NextResponse } from "next/server";
import { AccessConfigurationError, hasAdminSession } from "@/lib/access-control";
import { FirebaseConfigurationError, getFirebaseDatabase, describeFirebaseAccessError } from "@/lib/firebase";

type BookingAttendee = { name: string };

export async function GET(request: Request) {
  await connection();
  try {
    if (!hasAdminSession(request)) {
      return NextResponse.json({ error: "Admin access is required." }, { status: 401 });
    }

    const snapshot = await getFirebaseDatabase().collection("bookings").get();
    let checkedInBookings = 0;
    let checkedInGuests = 0;
    let totalGuests = 0;

    const bookings = snapshot.docs.map((document) => {
      const data = document.data();
      const attendees = Array.isArray(data.attendees)
        ? (data.attendees as BookingAttendee[])
            .filter((attendee) => attendee && typeof attendee.name === "string")
            .map((attendee) => ({ name: attendee.name }))
        : [];
      const checkedInAt = typeof data.checkedInAt === "string" ? data.checkedInAt : null;
      totalGuests += attendees.length;
      if (checkedInAt) {
        checkedInBookings += 1;
        checkedInGuests += attendees.length;
      }

      return {
        id: document.id,
        attendees,
        phone: typeof data.phone === "string" ? data.phone : "",
        invitationHolder:
          typeof data.invitationHolder === "string" ? data.invitationHolder : "",
        ticketType: data.ticketType === "couple" ? "couple" : "single",
        allocationType: data.allocationType === "vip" ? "vip" : "regular",
        tableNumber: typeof data.tableNumber === "number" ? data.tableNumber : null,
        seatAssignments: Array.isArray(data.seatAssignments)
          ? data.seatAssignments.filter((seat: unknown) => typeof seat === "string")
          : [],
        createdAt: typeof data.createdAt === "string" ? data.createdAt : "",
        checkedInAt,
      };
    });

    bookings.sort((left, right) => right.createdAt.localeCompare(left.createdAt));
    return NextResponse.json({
      stats: {
        totalBookings: bookings.length,
        totalGuests,
        checkedInBookings,
        checkedInGuests,
      },
      bookings,
    });
  } catch (error) {
    const firebaseAccessError = describeFirebaseAccessError(error);
    if (firebaseAccessError) {
      return NextResponse.json({ error: firebaseAccessError }, { status: 503 });
    }
    if (error instanceof FirebaseConfigurationError || error instanceof AccessConfigurationError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    console.error("Could not load the admin dashboard.", error);
    return NextResponse.json({ error: "The admin dashboard could not be loaded." }, { status: 500 });
  }
}
