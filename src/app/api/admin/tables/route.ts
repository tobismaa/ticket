import { connection, NextResponse } from "next/server";
import { AccessConfigurationError, hasAdminSession } from "@/lib/access-control";
import { FirebaseConfigurationError, getFirebaseDatabase, describeFirebaseAccessError } from "@/lib/firebase";

const TABLE_CAPACITY = 10;
const TABLES = Array.from({ length: 15 }, (_, index) => index + 1);
const VIP_TABLES = new Set([1, 2, 3]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function createEmptySeatCounts(): Record<string, number> {
  return Object.fromEntries(TABLES.map((tableNumber) => [String(tableNumber), 0]));
}

function readSeatCounts(value: unknown): Record<string, number> {
  if (!isRecord(value)) throw new Error("The Firestore table allocator data is invalid.");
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

export async function GET(request: Request) {
  await connection();
  try {
    if (!hasAdminSession(request)) {
      return NextResponse.json({ error: "Admin access is required." }, { status: 401 });
    }

    const firestore = getFirebaseDatabase();
    const allocatorSnapshot = await firestore.collection("system").doc("tableAllocator").get();

    let seatCounts: Record<string, number>;
    const allocator = allocatorSnapshot.data();
    if (allocatorSnapshot.exists && allocator?.version === 2) {
      seatCounts = readSeatCounts(allocator.seatCounts);
    } else {
      seatCounts = createEmptySeatCounts();
      const bookingsSnapshot = await firestore.collection("bookings").get();
      for (const booking of bookingsSnapshot.docs) {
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
        const key = String(tableNumber);
        seatCounts[key] += data.attendees.length;
      }
    }

    const tables = TABLES.map((tableNumber) => {
      const used = seatCounts[String(tableNumber)] ?? 0;
      return {
        tableNumber,
        allocationType: VIP_TABLES.has(tableNumber) ? "vip" : "regular",
        capacity: TABLE_CAPACITY,
        used,
        left: Math.max(0, TABLE_CAPACITY - used),
      } as const;
    });

    return NextResponse.json({ tables });
  } catch (error) {
    const firebaseAccessError = describeFirebaseAccessError(error);
    if (firebaseAccessError) {
      return NextResponse.json({ error: firebaseAccessError }, { status: 503 });
    }
    if (error instanceof FirebaseConfigurationError || error instanceof AccessConfigurationError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    console.error("Could not load table availability.", error);
    return NextResponse.json({ error: "Table availability could not be loaded." }, { status: 500 });
  }
}
