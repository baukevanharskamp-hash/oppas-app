export interface Persona { id: string; first_name: string; roles: string; status: string; age: number | null }

export interface Backend {
  mode: "demo" | "supabase";
  init(): Promise<void>;
  userId(): string | null;
  /** Roept een databasefunctie aan als de ingelogde gebruiker. */
  call<T = unknown>(fn: string, args?: Record<string, unknown>): Promise<T>;
  /** Roept een functie aan zonder in te loggen (alleen check_invite). */
  callAnon<T = unknown>(fn: string, args?: Record<string, unknown>): Promise<T>;
  /** Na een actie: meldingen verwerken. */
  afterWrite(): Promise<void>;
  signOut(): Promise<void>;
  deleteAccount(): Promise<void>;

  // Supabase-modus
  sendMagicLink?(email: string, next: string, allowCreate: boolean): Promise<void>;
  verifyCode?(email: string, code: string): Promise<void>;
  userEmail?(): string | null;
  signInWithGoogle?(next: string): Promise<void>;
  /** Start een betaling (Mollie) en geeft de betaalpagina terug. */
  startPayment?(requestId: string): Promise<string>;
  /** Na terugkomst: eigen openstaande betalingen nakijken. */
  checkPayments?(): Promise<boolean>;

  // Demo-modus
  personas?(): Promise<Persona[]>;
  setPersona?(id: string | null): void;
  createDemoUser?(): Promise<string>;
  timeTravel?(minutes: number): Promise<void>;
  reset?(): Promise<void>;
  onLocalNotification?: (n: { title: string; body: string; url: string }) => void;
}

export class AppError extends Error {}

/** Haalt een leesbare foutmelding uit een Postgres- of netwerkfout. */
export function errorMessage(e: unknown): string {
  const m = (e as { message?: string })?.message ?? String(e);
  return m.replace(/^error:\s*/i, "");
}
