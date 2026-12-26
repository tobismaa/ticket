import { connection, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { AccessConfigurationError, hasAdminSession } from "@/lib/access-control";
import { FirebaseConfigurationError, getFirebaseDatabase, describeFirebaseAccessError } from "@/lib/firebase";

const COLUMNS = [
  { header: "Guest name", key: "guest", width: 28 },
  { header: "Guest number", key: "guestNumber", width: 14 },
  { header: "Booking ticket code", key: "ticketCode", width: 36 },
  { header: "Code holder", key: "invitationHolder", width: 24 },
  { header: "Phone", key: "phone", width: 18 },
  { header: "Ticket type", key: "ticketType", width: 14 },
  { header: "Allocation", key: "allocationType", width: 14 },
  { header: "Table", key: "table", width: 10 },
  { header: "Seat", key: "seat", width: 10 },
  { header: "Registered at", key: "createdAt", width: 24 },
  { header: "Checked in at", key: "checkedInAt", width: 24 },
] as const;

function stringField(value: unknown) {
  return typeof value === "string" ? value : "";
}

export async function GET(request: Request) {
  await connection();
  try {
    if (!hasAdminSession(request)) {
      return NextResponse.json({ error: "Admin access is required." }, { status: 401 });
    }

    const snapshot = await getFirebaseDatabase().collection("bookings").get();
    const bookings = snapshot.docs
      .map((document) => ({ id: document.id, data: document.data() }))
      .sort((left, right) => stringField(left.data.createdAt).localeCompare(stringField(right.data.createdAt)));

    const workbook = new ExcelJS.Workbook();
    workbook.created = new Date();
    const sheet = workbook.addWorksheet("Registrations");
    sheet.columns = COLUMNS.map((column) => ({ ...column }));
    sheet.getRow(1).font = { bold: true };
    sheet.views = [{ state: "frozen", ySplit: 1 }];

    for (const { id, data } of bookings) {
      const attendees = Array.isArray(data.attendees) ? data.attendees : [];
      const seats = Array.isArray(data.seatAssignments)
        ? data.seatAssignments.filter((seat: unknown) => typeof seat === "string")
        : [];
      const table = typeof data.tableNumber === "number" ? data.tableNumber : null;

      attendees.forEach((attendee, index) => {
        const name = attendee && typeof attendee.name === "string" ? attendee.name : "";
        sheet.addRow({
          guest: name,
          guestNumber: index + 1,
          ticketCode: id,
          invitationHolder: stringField(data.invitationHolder),
          phone: stringField(data.phone),
          ticketType: data.ticketType === "couple" ? "Couple" : "Single",
          allocationType: data.allocationType === "vip" ? "VIP" : "Regular",
          table: table === null ? "" : String(table).padStart(2, "0"),
          seat: seats[index] ?? "",
          createdAt: stringField(data.createdAt),
          checkedInAt: stringField(data.checkedInAt),
        });
      });
    }

    const buffer = await workbook.xlsx.writeBuffer();
    const fileDate = new Date().toISOString().slice(0, 10);
    return new NextResponse(buffer, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="registrations-${fileDate}.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    const firebaseAccessError = describeFirebaseAccessError(error);
    if (firebaseAccessError) {
      return NextResponse.json({ error: firebaseAccessError }, { status: 503 });
    }
    if (error instanceof FirebaseConfigurationError || error instanceof AccessConfigurationError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    console.error("Could not export the registrations.", error);
    return NextResponse.json({ error: "The registrations could not be exported." }, { status: 500 });
  }
}
