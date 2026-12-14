import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";

export class FirebaseConfigurationError extends Error {
  constructor() {
    super(
      "Firebase is not configured. Copy .env.example to .env.local and add your Firebase service account values.",
    );
    this.name = "FirebaseConfigurationError";
  }
}

export function describeFirebaseAccessError(error: unknown): string | null {
  if (!(error instanceof Error)) return null;

  const message = error.message ?? "";
  const maybeCode = (error as { code?: unknown }).code;
  const code = typeof maybeCode === "number" || typeof maybeCode === "string" ? String(maybeCode) : "";

  const suffix = message ? ` (Firebase error: ${message})` : "";

  const isUnauthenticated =
    message.includes("UNAUTHENTICATED") ||
    message.toLowerCase().includes("unauthenticated") ||
    code === "16" ||
    code.includes("UNAUTHENTICATED");

  if (isUnauthenticated) {
    return (
      "Firebase rejected the configured service account credentials. " +
      "Verify FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY in .env.local, " +
      "ensure the service account key is active, and confirm the server time is correct." +
      suffix
    );
  }

  const isPermissionDenied =
    message.includes("PERMISSION_DENIED") ||
    message.toLowerCase().includes("permission_denied") ||
    code === "7" ||
    code.includes("PERMISSION_DENIED");

  if (isPermissionDenied) {
    return (
      "Firebase credentials are valid, but Firestore access was denied. " +
      "Confirm the service account has permission to read/write the required collections." +
      suffix
    );
  }

  return null;
}


export function getFirebaseDatabase(): Firestore {
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY;

  if (!projectId || !clientEmail || !privateKey) {
    throw new FirebaseConfigurationError();
  }

  const app =
    getApps().find((registeredApp) => registeredApp.name === "golden-table") ??
    initializeApp(
      {
        credential: cert({
          projectId,
          clientEmail,
          privateKey: privateKey.replace(/\\n/g, "\n"),
        }),
        projectId,
      },
      "golden-table",
    );

  return getFirestore(app);
}
