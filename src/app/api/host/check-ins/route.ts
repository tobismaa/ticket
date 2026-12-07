import { connection, NextResponse } from "next/server";
import { AccessConfigurationError, getActiveHostLabel } from "@/lib/access-control";
import { FirebaseConfigurationError, getFirebaseDatabase } from "@/lib/firebase";

export async function GET(request: Request) {
  await connection();
  try {
    const hostLabel = await getActiveHostLabel(request);
    if (hostLabel === null) {
      return NextResponse.json({ error: "Enter an active host access code to continue." }, { status: 401 });
    }

    const snapshot = await getFirebaseDatabase().collection("bookings").get();
    const checkedIn = snapshot.docs
      .map((document) => {
        const data = document.data();
        const attendees = Array.isArray(data.attendees)
          ? data.attendees
              .filter((attendee: unknown) =>
                typeof attendee === "object" &&
                attendee !== null &&
                "name" in attendee &&
                typeof attendee.name === "string",
              )
              .map((attendee: { name: string }) => ({ name: attendee.name }))
          : [];
        return {
          id: document.id,
          attendees,
          ticketType: data.ticketType === "couple" ? "couple" : "single",
          allocationType: data.allocationType === "vip" ? "vip" : "regular",
          tableNumber: typeof data.tableNumber === "number" ? data.tableNumber : null,
          seatAssignments: Array.isArray(data.seatAssignments)
            ? data.seatAssignments.filter((seat: unknown) => typeof seat === "string")
            : [],
          checkedInAt: typeof data.checkedInAt === "string" ? data.checkedInAt : null,
        };
      })
      .filter((booking) => booking.checkedInAt)
      .sort((left, right) => (right.checkedInAt ?? "").localeCompare(left.checkedInAt ?? ""));

    return NextResponse.json({ hostLabel, checkedIn });
  } catch (error) {
    if (error instanceof FirebaseConfigurationError || error instanceof AccessConfigurationError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    console.error("Could not load the check-in list.", error);
    return NextResponse.json({ error: "The checked-in guest list could not be loaded." }, { status: 500 });
  }
}
