import { connection, NextResponse } from "next/server";
import {
  AccessConfigurationError,
  encryptInvitationCode,
  hasAdminSession,
} from "@/lib/access-control";
import { FirebaseConfigurationError, getFirebaseDatabase, describeFirebaseAccessError } from "@/lib/firebase";
import {
  generateInvitationCode,
  hashInvitationCode,
  type InvitationAllocationType,
  type InvitationTicketType,
} from "@/lib/invitation-codes";

const MAX_CODES_PER_BATCH = 100;

type GeneratedInvitation = {
  code: string;
  ticketType: InvitationTicketType;
  allocationType: InvitationAllocationType;
  tableNumber: number | null;
  id: string;
};

class InvitationCodeCollisionError extends Error {}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function createUniqueBatch(
  singleCount: number,
  coupleCount: number,
  allocationType: InvitationAllocationType,
  tableNumbers: number[],
): GeneratedInvitation[] {
  const generated: GeneratedInvitation[] = [];
  const codes = new Set<string>();
  let tablePointer = 0;

  const nextTableNumber = () => {
    if (tableNumbers.length === 0) return null;
    const tableNumber = tableNumbers[tablePointer % tableNumbers.length];
    tablePointer += 1;
    return tableNumber;
  };

  for (const [ticketType, count] of [
    ["single", singleCount],
    ["couple", coupleCount],
  ] as const) {
    let generatedForType = 0;
    while (generatedForType < count) {
      const code = generateInvitationCode();
      if (codes.has(code)) continue;
      codes.add(code);
      generated.push({
        code,
        ticketType,
        allocationType,
        tableNumber: nextTableNumber(),
        id: hashInvitationCode(code),
      });
      generatedForType += 1;
    }
  }

  return generated;
}

export async function GET(request: Request) {
  await connection();
  try {
    if (!hasAdminSession(request)) {
      return NextResponse.json({ error: "Admin access is required." }, { status: 401 });
    }

    const snapshot = await getFirebaseDatabase().collection("invitationCodes").get();
    const codes = snapshot.docs
      .map((document) => {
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
        return {
          id: document.id,
          assignedTo: data.assignedTo,
          ticketType: data.ticketType,
          allocationType: data.allocationType === "vip" ? "vip" : "regular",
          tableNumber: typeof data.tableNumber === "number" && Number.isInteger(data.tableNumber) ? data.tableNumber : null,
          createdAt: typeof data.createdAt === "string" ? data.createdAt : "",
          redeemedAt: typeof data.redeemedAt === "string" ? data.redeemedAt : null,
          bookingId: typeof data.bookingId === "string" ? data.bookingId : null,
          revokedAt: typeof data.revokedAt === "string" ? data.revokedAt : null,
        };
      })
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
    return NextResponse.json({ codes });
  } catch (error) {
    const firebaseAccessError = describeFirebaseAccessError(error);
    if (firebaseAccessError) {
      return NextResponse.json({ error: firebaseAccessError }, { status: 503 });
    }
    if (error instanceof FirebaseConfigurationError || error instanceof AccessConfigurationError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    console.error("Could not load invitation codes.", error);
    return NextResponse.json({ error: "Invitation codes could not be loaded." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    if (!hasAdminSession(request)) {
      return NextResponse.json({ error: "Admin access is required." }, { status: 401 });
    }

    let payload: unknown;
    try {
      payload = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Enter the code holder, allocation type, and ticket quantities." },
        { status: 400 },
      );
    }

    if (!isRecord(payload)) {
      return NextResponse.json(
        { error: "Enter the code holder, allocation type, and ticket quantities." },
        { status: 400 },
      );
    }

    const assignedTo = typeof payload.assignedTo === "string" ? payload.assignedTo.trim() : "";
    const allocationType = payload.allocationType;
    const requestedTableNumbers = payload.tableNumbers;
    const singleCount = payload.singleCount;
    const coupleCount = payload.coupleCount;

    const tableNumbers =
      requestedTableNumbers === undefined
        ? []
        : Array.isArray(requestedTableNumbers)
          ? requestedTableNumbers
          : null;

    const hasValidTableNumbers =
      tableNumbers !== null &&
      tableNumbers.every(
        (tableNumber) => typeof tableNumber === "number" && Number.isInteger(tableNumber),
      ) &&
      new Set(tableNumbers).size === tableNumbers.length;

    if (
      !assignedTo ||
      assignedTo.length > 60 ||
      (allocationType !== "vip" && allocationType !== "regular") ||
      !hasValidTableNumbers ||
      (tableNumbers !== null && tableNumbers.some((tableNumber) => tableNumber < 1 || tableNumber > 15)) ||
      (tableNumbers !== null && allocationType === "vip" && tableNumbers.some((tableNumber) => tableNumber > 3)) ||
      (tableNumbers !== null && allocationType === "regular" && tableNumbers.some((tableNumber) => tableNumber < 4)) ||
      typeof singleCount !== "number" ||
      !Number.isInteger(singleCount) ||
      singleCount < 0 ||
      typeof coupleCount !== "number" ||
      !Number.isInteger(coupleCount) ||
      coupleCount < 0 ||
      singleCount + coupleCount < 1 ||
      singleCount + coupleCount > MAX_CODES_PER_BATCH
    ) {
      return NextResponse.json(
        { error: "Enter a code holder and allocation type, then generate 1–100 single and/or couple codes." },
        { status: 400 },
      );
    }

    if (tableNumbers === null) {
      return NextResponse.json(
        { error: "Choose valid table numbers, or leave table choice on auto." },
        { status: 400 },
      );
    }

    const invitations = createUniqueBatch(singleCount, coupleCount, allocationType, tableNumbers);
    const firestore = getFirebaseDatabase();
    const references = invitations.map((invitation) =>
      firestore.collection("invitationCodes").doc(invitation.id),
    );
    const createdAt = new Date().toISOString();

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const batch = attempt === 0
        ? invitations
        : createUniqueBatch(singleCount, coupleCount, allocationType, tableNumbers);
      const batchReferences = attempt === 0
        ? references
        : batch.map((invitation) =>
            firestore.collection("invitationCodes").doc(invitation.id),
          );
      try {
        await firestore.runTransaction(async (transaction) => {
          const snapshots = await Promise.all(batchReferences.map((reference) => transaction.get(reference)));
          if (snapshots.some((snapshot) => snapshot.exists)) {
            throw new InvitationCodeCollisionError();
          }

          batchReferences.forEach((reference, index) => {
            const invitation = batch[index];
            transaction.create(reference, {
              assignedTo,
              ticketType: invitation.ticketType,
              allocationType: invitation.allocationType,
              tableNumber: invitation.tableNumber,
              createdAt,
              redeemedAt: null,
              bookingId: null,
              revokedAt: null,
              encryptedCode: encryptInvitationCode(invitation.code),
            });
          });
        });

        return NextResponse.json(
          {
            codes: batch.map((invitation) => ({
              id: invitation.id,
              code: invitation.code,
              assignedTo,
              ticketType: invitation.ticketType,
              allocationType: invitation.allocationType,
              tableNumber: invitation.tableNumber,
              createdAt,
            })),
          },
          { status: 201 },
        );
      } catch (error) {
        const firebaseAccessError = describeFirebaseAccessError(error);
        if (firebaseAccessError) {
          return NextResponse.json({ error: firebaseAccessError }, { status: 503 });
        }
        if (error instanceof InvitationCodeCollisionError) continue;
        throw error;
      }
    }

    throw new Error("Could not generate unique invitation codes after several attempts.");
  } catch (error) {
    const firebaseAccessError = describeFirebaseAccessError(error);
    if (firebaseAccessError) {
      return NextResponse.json({ error: firebaseAccessError }, { status: 503 });
    }
    if (error instanceof FirebaseConfigurationError || error instanceof AccessConfigurationError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    console.error("Could not create invitation codes.", error);
    return NextResponse.json({ error: "Invitation codes could not be created." }, { status: 500 });
  }
}
