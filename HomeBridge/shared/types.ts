export interface Property {
  id: string;
  landlord_id: string;
  title: string;
  description: string;
  city: string;
  latitude?: number | null;
  longitude?: number | null;
  province: string;
  university: string;
  address: string;
  monthly_rent: number;
  room_type: string;
  bedrooms: number;
  bathrooms: number;
  amenities: string[];
  available_from: string;
  status: "active" | "unavailable" | "archived";
  is_demo: boolean;
  created_at: string;
  property_images: { id: string; image_url: string; storage_path?: string }[];
}
export interface Profile {
  id: string;
  full_name: string;
  email: string;
  role: "student" | "landlord";
  preferred_timezone: string;
}
export interface Slot {
  id: string;
  start_time: string;
  end_time: string;
  viewing_type: "virtual" | "in-person";
  meeting_url?: string;
  removed?: boolean;
}
export interface Appointment extends Slot {
  status: "confirmed" | "cancelled" | "completed";
  property_id: string;
  // What the listing said when the viewing was booked. The agreement, kept.
  title: string;
  address: string;
  // What the listing says now, so a change can be pointed out rather than
  // quietly swapped in. Absent on a server that has not run 004.
  current_title?: string;
  current_address?: string;
  // The landlord is shown these while the viewing stands and never again once
  // it is called off, so both are null on a cancelled booking when the reader
  // is the landlord. A student always sees their own. Absent on a server that
  // has not run 007, where the fields were always present for both parties.
  student_name: string | null;
  student_email: string | null;
  student_contact_withdrawn?: boolean;
  cancelled_by?: string | null;
  cancelled_at?: string | null;
}
// A notice is a record of what a recipient was told, at the time it happened.
// The wording is stored with the row rather than rebuilt from the listing, so
// a later edit cannot reach backwards and change what someone was told.
export interface Notice {
  id: string;
  kind:
    | "booking_confirmed"
    | "booking_cancelled"
    | "booking_completed"
    | "listing_retired";
  title: string;
  body: string;
  booking_id: string | null;
  property_id: string | null;
  actor_id: string | null;
  read_at: string | null;
  created_at: string;
}
export interface Notices {
  unread: number;
  items: Notice[];
}
