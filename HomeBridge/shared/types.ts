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
  // The landlord is shown these while the viewing is coming up and for 30 days
  // after its slot ended, and never again: both are null to him on a cancelled
  // booking, and on one whose slot ended more than 30 days ago whatever its
  // status says. A student always sees their own, in every state and for ever.
  // Absent on a server that has not run 007, where the fields were always
  // present for both parties.
  student_name: string | null;
  student_email: string | null;
  // Describes the landlord's access and not the reader's, so a student sees it
  // true on her own cancelled booking and still reads her own name below it.
  student_contact_withdrawn?: boolean;
  // Why, so the product can say which of the two happened rather than guess.
  // 'cancelled' wins when both are true: it is the one the student acted on.
  // Absent on a server that has not run 008.
  student_contact_withdrawn_reason?: "cancelled" | "retention_elapsed" | null;
  // When the window closes, or null once it has and on a cancelled booking,
  // where there is no window. Absent on a server that has not run 008.
  student_contact_until?: string | null;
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
