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
  const message = error.message;

  let suffix = "";
  if (message) suffix = ' (Firebase error: ' + message + ')';

  if (message.includes('UNAUTHENTICATED')) {
    return (
      'Firebase rejected the configured service account credentials.\n' +
      'Verify FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY in .env.local, ' +
      'ensure the service account key is active, and confirm the server time is correct.' +
      suffix
    );
  }

  if (message.includes('PERMISSION_DENIED')) {
    return (
      'Firebase credentials are valid, but Firestore access was denied.\n' +
      'Confirm the service account has permission to read/write the required collections.' +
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
