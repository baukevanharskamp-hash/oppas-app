// Zonder Supabase-gegevens draait de app in demo-modus: alles lokaal in je browser.
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
export const DEMO = process.env.NEXT_PUBLIC_DEMO_MODE === "true" || !SUPABASE_URL || !SUPABASE_ANON_KEY;
export const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";
export const APP_NAME = "Oppassen in de Boefjeswijk";
export const APP_SUBTITLE = "Bouvy Wijk, Muiden";

// Verdienmodel: staat standaard UIT. Zie README ("Verdienmodel"). Geen betalingen in de app;
// aan = na de eerste bevestigde oppas van een gezin een vriendelijke vraag om een vrijwillige
// bijdrage via een externe betaallink (bv. Tikkie of bunq.me) die de beheerder instelt.
export const FEATURE_BIJDRAGE = process.env.NEXT_PUBLIC_FEATURE_BIJDRAGE === "true";
export const BIJDRAGE_URL = process.env.NEXT_PUBLIC_BIJDRAGE_URL ?? "";
export const BIJDRAGE_TEKST = process.env.NEXT_PUBLIC_BIJDRAGE_TEKST ??
  "Je eerste oppas via de buurtapp is geregeld! De app is gratis en zonder commissie. Wil je de beheerder bedanken met een kleine vrijwillige bijdrage?";
