import { connection, NextResponse } from "next/server";
import {
  AccessConfigurationError,
  getActiveHostAccessScope,
  isTableInHostScope,
} from "@/lib/access-control";
import { FirebaseConfigurationError, getFirebaseDatabase } from "@/lib/firebase";

type BookingSuggestion = {
  ticketCode: string;
  phone: string;
  tableNumber: number | null;
  checkedInAt: string | null;
  attendees: Array<{ name: string }>;
};

function normalizePhone(value: string) {
  return value.replace(/\D/g, "");
}

export async function GET(request: Request) {
  await connection();

  try {
    const hostScope = await getActiveHostAccessScope(request);
    if (hostScope === null) {
      return NextResponse.json({ error: "Enter an active host access code to continue." }, { status: 401 });
    }

    const url = new URL(request.url);
    const query = (url.searchParams.get("q") ?? "").trim();
    if (query.length < 2) {
      return NextResponse.json({ matches: [] as BookingSuggestion[] });
    }

    const normalizedQuery = query.toLowerCase();
    const queryDigits = normalizePhone(query);

    const snapshot = await getFirebaseDatabase().collection("bookings").get();
    const matches: BookingSuggestion[] = [];

    for (const document of snapshot.docs) {
      const data = document.data();
      const phone = typeof data.phone === "string" ? data.phone : "";
      const phoneDigits = normalizePhone(phone);
      const tableNumber =
        typeof data.tableNumber === "number" && Number.isInteger(data.tableNumber)
          ? data.tableNumber
          : null;
      if (!isTableInHostScope(tableNumber, hostScope)) {
        continue;
      }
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

      const matchesName = attendees.some((attendee) => attendee.name.toLowerCase().includes(normalizedQuery));
      const matchesPhone = queryDigits.length > 0 && phoneDigits.includes(queryDigits);
      if (!matchesName && !matchesPhone) continue;

      matches.push({
        ticketCode: document.id,
        phone,
        tableNumber,
        checkedInAt: typeof data.checkedInAt === "string" ? data.checkedInAt : null,
        attendees,
      });

      if (matches.length >= 12) {
        break;
      }
    }

    matches.sort((left, right) => {
      const leftName = left.attendees.map((attendee) => attendee.name).join(" & ");
      const rightName = right.attendees.map((attendee) => attendee.name).join(" & ");
      return leftName.localeCompare(rightName);
    });

    return NextResponse.json({ matches: matches.slice(0, 8) });
  } catch (error) {
    if (error instanceof FirebaseConfigurationError || error instanceof AccessConfigurationError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    console.error("Could not search reservations.", error);
    return NextResponse.json({ error: "Reservation search failed. Please try again." }, { status: 500 });
  }
}
