import { randomBytes } from "node:crypto";
import { connection, NextResponse } from "next/server";
import {
  AccessConfigurationError,
  encryptHostAccessCode,
  hasAdminSession,
  hashHostAccessCode,
} from "@/lib/access-control";
import { FirebaseConfigurationError, getFirebaseDatabase, describeFirebaseAccessError } from "@/lib/firebase";

const MIN_TABLE = 1;
const MAX_TABLE = 15;

export async function GET(request: Request) {
  await connection();
  try {
    if (!hasAdminSession(request)) {
      return NextResponse.json({ error: "Admin access is required." }, { status: 401 });
    }

    const snapshot = await getFirebaseDatabase().collection("hostAccessCodes").get();
    const codes = snapshot.docs
      .map((document) => {
        const data = document.data();
        return {
          id: document.id,
          label: typeof data.label === "string" ? data.label : "Host",
          tableRangeStart:
            typeof data.tableRangeStart === "number" && Number.isInteger(data.tableRangeStart)
              ? data.tableRangeStart
              : null,
          tableRangeEnd:
            typeof data.tableRangeEnd === "number" && Number.isInteger(data.tableRangeEnd)
              ? data.tableRangeEnd
              : null,
          createdAt: typeof data.createdAt === "string" ? data.createdAt : "",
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
    console.error("Could not load host access codes.", error);
    return NextResponse.json({ error: "Host access codes could not be loaded." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    if (!hasAdminSession(request)) {
      return NextResponse.json({ error: "Admin access is required." }, { status: 401 });
    }

    const payload: unknown = await request.json();
    if (
      typeof payload !== "object" ||
      payload === null ||
      !("label" in payload) ||
      typeof payload.label !== "string"
    ) {
      return NextResponse.json({ error: "Enter a name for this host code." }, { status: 400 });
    }
    const data = payload as Record<string, unknown>;
    const label = typeof data.label === "string" ? data.label.trim() : "";
    if (!label || label.length > 60) {
      return NextResponse.json(
        { error: "The host name must be between 1 and 60 characters." },
        { status: 400 },
      );
    }

    const rawStart =
      typeof data.tableRangeStart === "number" && Number.isInteger(data.tableRangeStart)
        ? data.tableRangeStart
        : null;
    const rawEnd =
      typeof data.tableRangeEnd === "number" && Number.isInteger(data.tableRangeEnd)
        ? data.tableRangeEnd
        : null;

    if (
      (rawStart !== null && (rawStart < MIN_TABLE || rawStart > MAX_TABLE)) ||
      (rawEnd !== null && (rawEnd < MIN_TABLE || rawEnd > MAX_TABLE))
    ) {
      return NextResponse.json(
        { error: "Table range values must be between 1 and 15." },
        { status: 400 },
      );
    }

    if ((rawStart === null) !== (rawEnd === null)) {
      return NextResponse.json(
        { error: "Set both table range start and end, or leave both empty." },
        { status: 400 },
      );
    }

    if (rawStart !== null && rawEnd !== null && rawStart > rawEnd) {
      return NextResponse.json(
        { error: "Table range start cannot be greater than table range end." },
        { status: 400 },
      );
    }

    const accessCode = randomBytes(24).toString("base64url");
    const createdAt = new Date().toISOString();
    const firestore = getFirebaseDatabase();
    const codes = firestore.collection("hostAccessCodes");
    const assignmentLock = firestore.collection("systemState").doc("hostTableAssignments");
    const codeReference = codes.doc(hashHostAccessCode(accessCode));
    const encryptedCode = encryptHostAccessCode(accessCode);
    const conflictingHost = await firestore.runTransaction(async (transaction) => {
      await transaction.get(assignmentLock);
      const existingCodes = await transaction.get(codes);
      const conflict = existingCodes.docs.find((document) => {
        const existing = document.data();
        if (existing.revokedAt) return false;

        const hasRange = Number.isInteger(existing.tableRangeStart) && Number.isInteger(existing.tableRangeEnd);
        const existingStart = hasRange ? existing.tableRangeStart : MIN_TABLE;
        const existingEnd = hasRange ? existing.tableRangeEnd : MAX_TABLE;
        return (rawStart ?? MIN_TABLE) <= existingEnd && existingStart <= (rawEnd ?? MAX_TABLE);
      });

      if (conflict) {
        const existing = conflict.data();
        return typeof existing.label === "string" && existing.label ? existing.label : "another host";
      }

      transaction.set(assignmentLock, { updatedAt: createdAt });
      transaction.create(codeReference, {
        label,
        tableRangeStart: rawStart,
        tableRangeEnd: rawEnd,
        createdAt,
        revokedAt: null,
        encryptedCode,
      });
      return null;
    });

    if (conflictingHost) {
      return NextResponse.json(
        { error: `Some tables in this range are already assigned to ${conflictingHost}. Choose another range or revoke the existing host code.` },
        { status: 409 },
      );
    }

    return NextResponse.json(
      { accessCode, label, tableRangeStart: rawStart, tableRangeEnd: rawEnd, createdAt },
      { status: 201 },
    );
  } catch (error) {
    const firebaseAccessError = describeFirebaseAccessError(error);
    if (firebaseAccessError) {
      return NextResponse.json({ error: firebaseAccessError }, { status: 503 });
    }
    if (error instanceof FirebaseConfigurationError || error instanceof AccessConfigurationError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    if (error instanceof SyntaxError) {
      return NextResponse.json({ error: "Enter a name for this host code." }, { status: 400 });
    }
    console.error("Could not create a host access code.", error);
    return NextResponse.json({ error: "Host access code could not be created." }, { status: 500 });
  }
}
