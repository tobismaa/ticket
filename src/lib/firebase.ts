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
