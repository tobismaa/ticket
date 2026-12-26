import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import type { QuerySnapshot } from "firebase-admin/firestore";
import QRCode from "qrcode";
import { FirebaseConfigurationError, getFirebaseDatabase } from "@/lib/firebase";
import {
  hashInvitationCode,
  normalizeInvitationCode,
} from "@/lib/invitation-codes";
import { SEAT_LETTERS } from "@/lib/seating";

const TABLE_CAPACITY = 10;
const VIP_TABLES = [1, 2, 3];
const REGULAR_TABLES = Array.from({ length: 12 }, (_, index) => index + 4);
const TABLES = Array.from({ length: 15 }, (_, index) => index + 1);
const allowedGenders = new Set(["", "woman", "man", "nonbinary"]);
type SeatCounts = Record<string, number>;

type GuestInput = {
  name: string;
  gender: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function createEmptySeatCounts(): SeatCounts {
  return Object.fromEntries(TABLES.map((tableNumber) => [String(tableNumber), 0]));
}

function readSeatCounts(value: unknown): SeatCounts {
  if (!isRecord(value)) {
    throw new Error("The Firestore table allocator data is invalid.");
  }

  const seatCounts = createEmptySeatCounts();
  for (const tableNumber of TABLES) {
    const count = value[String(tableNumber)];
    if (typeof count !== "number" || !Number.isInteger(count) || count < 0 || count > TABLE_CAPACITY) {
      throw new Error("The Firestore table allocator data is invalid.");
    }
    seatCounts[String(tableNumber)] = count;
  }
  return seatCounts;
}

function migrateSeatCounts(bookings: QuerySnapshot): SeatCounts {
  const seatCounts = createEmptySeatCounts();
  for (const booking of bookings.docs) {
    const data = booking.data();
    const tableNumber = data.tableNumber;
    if (
      typeof tableNumber !== "number" ||
      !Number.isInteger(tableNumber) ||
      tableNumber < 1 ||
      tableNumber > TABLES.length
    ) {
      continue;
    }
    if (!Array.isArray(data.attendees)) {
      throw new Error("An existing reservation has invalid attendee data.");
    }

    const tableKey = String(tableNumber);
    const occupied = seatCounts[tableKey] + data.attendees.length;
    if (occupied > TABLE_CAPACITY) {
      throw new Error(`Existing reservations exceed the capacity of table ${tableNumber}.`);
    }
    seatCounts[tableKey] = occupied;
  }
  return seatCounts;
}

function validateGuests(value: unknown): GuestInput[] | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > 2) {
    return null;
  }

  const guests: GuestInput[] = [];
  for (const guest of value) {
    if (!isRecord(guest) || typeof guest.name !== "string") {
      return null;
    }

    const name = guest.name.trim();
    const gender = typeof guest.gender === "string" ? guest.gender : "";
    if (!name || name.length > 100 || !allowedGenders.has(gender)) {
      return null;
    }
    guests.push({ name, gender });
  }

  return guests;
}

export async function POST(request: Request) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Please submit a valid reservation." }, { status: 400 });
  }

  if (!isRecord(payload)) {
    return NextResponse.json({ error: "Please submit a valid reservation." }, { status: 400 });
  }

  const invitationCode = normalizeInvitationCode(payload.invitationCode);
  const phone = typeof payload.phone === "string" ? payload.phone.trim() : "";
  const phoneDigits = phone.replace(/\D/g, "");
  const guests = validateGuests(payload.attendees);

  if (
    !invitationCode ||
    phoneDigits.length < 7 ||
    phone.length > 24 ||
    !/^[+()\d\s.-]+$/.test(phone) ||
    !guests
  ) {
    return NextResponse.json(
      { error: "Check the invitation code, guest names, and mobile number, then try again." },
      { status: 400 },
    );
  }

  const ticketCode = randomBytes(24).toString("base64url");
  try {
    const qrCode = await QRCode.toDataURL(ticketCode, {
      errorCorrectionLevel: "M",
      margin: 2,
      width: 280,
      color: { dark: "#171713", light: "#ffffff" },
    });
    const createdAt = new Date().toISOString();
    const firestore = getFirebaseDatabase();
    const allocatorReference = firestore.collection("system").doc("tableAllocator");
    const bookingReference = firestore.collection("bookings").doc(ticketCode);
    const invitationReference = firestore
      .collection("invitationCodes")
      .doc(hashInvitationCode(invitationCode));

    const allocation = await firestore.runTransaction(async (transaction) => {
      const [allocatorSnapshot, invitationSnapshot] = await Promise.all([
        transaction.get(allocatorReference),
        transaction.get(invitationReference),
      ]);
      if (
        !invitationSnapshot.exists ||
        invitationSnapshot.get("revokedAt") ||
        invitationSnapshot.get("redeemedAt")
      ) {
        throw new InvitationRedemptionError(
          "That invitation code is invalid or has already been used.",
          409,
        );
      }

      const invitationData = invitationSnapshot.data();
      const ticketType = invitationData?.ticketType;
      const allocationType = invitationData?.allocationType ?? "regular";
      const assignedTo = invitationData?.assignedTo;
      if (
        (ticketType !== "single" && ticketType !== "couple") ||
        (allocationType !== "vip" && allocationType !== "regular") ||
        typeof assignedTo !== "string"
      ) {
        throw new Error("The invitation code data is invalid.");
      }
      if (guests.length !== (ticketType === "couple" ? 2 : 1)) {
        throw new InvitationRedemptionError(
          `This code is for a ${ticketType} ticket. Enter the required number of guest names.`,
          400,
        );
      }

      const tablePreference = invitationData?.tableNumber;
      const preferredTableNumber =
        typeof tablePreference === "number" && Number.isInteger(tablePreference)
          ? tablePreference
          : null;

      if (preferredTableNumber !== null) {
        if (preferredTableNumber < 1 || preferredTableNumber > TABLES.length) {
          throw new Error("The invitation code data is invalid.");
        }
        const allowedTables = allocationType === "vip" ? VIP_TABLES : REGULAR_TABLES;
        if (!allowedTables.includes(preferredTableNumber)) {
          throw new InvitationRedemptionError(
            "This invitation code is not valid for the selected table allocation.",
            400,
          );
        }
      }

      const [existingPhoneDigits, existingLegacyPhone] = await Promise.all([
        transaction.get(
          firestore.collection("bookings").where("phoneDigits", "==", phoneDigits).limit(1),
        ),
        transaction.get(
          firestore.collection("bookings").where("phone", "==", phone).limit(1),
        ),
      ]);

      if (!existingPhoneDigits.empty || !existingLegacyPhone.empty) {
        throw new InvitationRedemptionError(
          "That phone number has already been used for a reservation.",
          409,
        );
      }

      const allocator = allocatorSnapshot.data();
      const seatCounts = allocatorSnapshot.exists && allocator?.version === 2
        ? readSeatCounts(allocator.seatCounts)
        : migrateSeatCounts(await transaction.get(firestore.collection("bookings")));
      const eligibleTables = preferredTableNumber !== null
        ? [preferredTableNumber]
        : (allocationType === "vip" ? VIP_TABLES : REGULAR_TABLES);
      const tableNumber = eligibleTables.find(
        (candidate) =>
          seatCounts[String(candidate)] + guests.length <= TABLE_CAPACITY,
      );
      if (tableNumber === undefined) {
        throw new InvitationRedemptionError(
          preferredTableNumber !== null
            ? `No seats remain for table ${preferredTableNumber}.`
            : `No seats remain for ${allocationType === "vip" ? "VIP" : "regular"} reservations.`,
          409,
        );
      }
      const tableBookings = await transaction.get(
        firestore.collection("bookings").where("tableNumber", "==", tableNumber),
      );
      const occupiedSeats = new Set(
        tableBookings.docs.flatMap((booking) => {
          const seats = booking.get("seatAssignments");
          return Array.isArray(seats) ? seats : [];
        }),
      );
      const seatAssignments: string[] = [];
      for (const letter of SEAT_LETTERS) {
        if (seatAssignments.length === guests.length) break;
        const seat = `${tableNumber}${letter}`;
        if (!occupiedSeats.has(seat)) seatAssignments.push(seat);
      }
      if (seatAssignments.length < guests.length) {
        throw new InvitationRedemptionError(`No seats remain for table ${tableNumber}.`, 409);
      }
      seatCounts[String(tableNumber)] += guests.length;

      transaction.create(bookingReference, {
        ticketCode,
        ticketType,
        allocationType,
        phone,
        phoneDigits,
        invitationCodeId: invitationReference.id,
        invitationHolder: assignedTo,
        tableNumber,
        seatAssignments,
        attendees: guests,
        createdAt,
        checkedInAt: null,
      });
      transaction.set(allocatorReference, { version: 2, seatCounts });
      transaction.update(invitationReference, { redeemedAt: createdAt, bookingId: ticketCode });
      return { tableNumber, seatAssignments, ticketType, allocationType };
    });

    return NextResponse.json({
      ticketCode,
      qrCode,
      tableNumber: allocation.tableNumber,
      seatAssignments: allocation.seatAssignments,
      ticketType: allocation.ticketType,
      allocationType: allocation.allocationType,
      attendees: guests,
      createdAt,
    });
  } catch (error) {
    if (error instanceof InvitationRedemptionError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof FirebaseConfigurationError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    console.error("Could not save the reservation.", error);
    return NextResponse.json(
      { error: "We couldn't save your reservation. Please try again." },
      { status: 500 },
    );
  }
}

class InvitationRedemptionError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "InvitationRedemptionError";
  }
}
