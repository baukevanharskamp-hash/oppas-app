export type Channel = "push" | "email" | "sms";

export interface Me {
  id: string; first_name: string; street_id: string; street: string; household_id: string;
  is_parent: boolean; is_sitter: boolean; is_admin: boolean; status: "pending" | "active" | "paused";
  /** Zelf op pauze tot dit moment (null = niet op pauze). */
  away_until?: string | null;
  photo_url: string | null; contact_channels: Channel[];
  last_name: string; phone: string; email: string; house_number: string; postcode?: string; birthdate: string; age: number;
  iban: string; pay_link: string;
  sitter: { experience_tags: string[]; experience_text: string; hourly_rate: number; show_repeat?: boolean } | null;
  push_count: number;
  guardians: { guardian_id: string; first_name: string; approved: boolean; max_end_weekday: string; max_end_weekend: string }[];
  children: { minor_id: string; first_name: string; status: string; approved: boolean; age: number; max_end_weekday: string; max_end_weekend: string }[];
  settings: { wijk: string; sms_enabled: boolean };
}

export interface RequestRow {
  id: string; parent_id: string; kind: "eenmalig" | "wekelijks"; start_date: string; series_end_date: string | null;
  start_time: string; end_time: string; budget_per_hour: number | null; allow_over_budget: boolean;
  children_count: number; children_ages: number[]; min_sitter_age: number; note: string; tasks?: string[]; is_urgent: boolean;
  escalate_after_minutes: number; status: "open" | "ingevuld" | "geannuleerd"; created_at: string;
  parent_first_name?: string; parent_photo_url?: string | null; street?: string;
  /** Tot dit moment ligt het verzoek alleen bij de vaste oppassers (null = bij iedereen die past). */
  regulars_until?: string | null;
}

export interface Occurrence { id: string; request_id: string; date: string; status: "open" | "ingevuld" | "geannuleerd" }

export interface PublicSitter {
  id: string; first_name: string; street: string; photo_url: string | null; age: number; is_minor: boolean;
  experience_tags: string[]; experience_text: string; hourly_rate: number;
  /** Aantal gezinnen dat deze oppas vaker vroeg; alleen gevuld vanaf drie en als de oppas het toont. */
  repeat_families?: number | null;
}

/** Oppasbriefje van een huishouden. */
export interface SitterNote { bedtime: string; food: string; house: string; emergency: string; doctor: string; health: string; other: string; updated_at?: string }

/** Vrij moment dat een oppas zelf doorgaf. */
export interface Offer { id: string; date: string; start_time: string; end_time: string; sitter?: PublicSitter }

export interface Person { id: string; first_name: string; photo_url?: string | null; street: string; last_name?: string | null; phone?: string | null; email?: string | null; house_number?: string | null; age?: number;
  iban?: string | null; pay_link?: string | null; hourly_rate?: number | null }

export interface Booking {
  id: string; status: "voorgesteld" | "bevestigd" | "geannuleerd" | "afgerond"; request_id: string; occurrence_id: string;
  date: string; start_time: string; end_time: string; children_count: number; children_ages: number[]; note: string;
  role: "ouder" | "oppas" | "meekijker"; has_feedback: boolean; has_note?: boolean; unlocked?: boolean; chat_open?: boolean; parent: Person; sitter: Person;
  sitter_guardians: { first_name: string; last_name: string | null; phone: string | null; email: string | null }[];
  cancel_reason: string | null;
  hours: HoursClaim | null;
}

export interface HoursClaim {
  booking_id: string; submitted_by: string; start_time: string; end_time: string; hours: number; rate: number; amount: number;
  note: string; status: "ingediend" | "bevestigd" | "afgewezen"; answered_by: string | null; answer_note: string; paid_at: string | null;
}

export interface NotificationRow {
  id: string; kind: string; channel: string; title: string; body: string; url: string; status: string;
  reason: string; created_at: string; scheduled_for: string; sent_at: string | null;
}

/** Wat de oppas o.a. doet (zelfde lijst als request_tasks() in de database). */
export const TASKS: Record<string, string> = {
  slapen: "Kinderen slapen al", eten: "Samen eten", fles: "Flesje geven", luier: "Luier verschonen", bad: "In bad doen", bed: "Naar bed brengen",
  voorlezen: "Voorlezen", spelen: "Spelen / naar buiten", huiswerk: "Huiswerk helpen", ophalen: "Van school of opvang halen",
  brengen: "Naar sport of club brengen", huisdier: "Huisdier verzorgen", medicijnen: "Medicijnen geven (oppas 18+)",
};

export const TAGS: Record<string, string> = {
  babys: "Baby's", peuters: "Peuters", schoolkinderen: "Schoolkinderen", huiswerk: "Huiswerkhulp",
  sport: "Buitenspelen & sport", ehbo: "Kinder-EHBO", koken: "Kan koken", zwemdiploma: "Zwemdiploma",
};
