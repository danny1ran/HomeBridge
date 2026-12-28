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
  // The mirror of the four fields above, and governed by the same clause in
  // the same function: the student is shown the owner's name and email while
  // the viewing is coming up and for 30 days after its slot ended, and never
  // again. Both are null to her on a cancelled booking. An owner always sees
  // his own, in every state and for ever. Absent on a server that has not run
  // 009, which is every server before this round: until then a student could
  // not learn the name of the person whose address she was being sent to.
  landlord_name?: string | null;
  landlord_email?: string | null;
  // Describes the student's access and not the reader's, so an owner sees it
  // true on a cancelled booking and still reads his own name below it.
  landlord_contact_withdrawn?: boolean;
  landlord_contact_withdrawn_reason?: "cancelled" | "retention_elapsed" | null;
  landlord_contact_until?: string | null;
  cancelled_by?: string | null;
  cancelled_at?: string | null;
}
// What anyone looking at a listing may learn about its owner, before any
// booking exists. No surname and no email: a listing is public, it already
// carries a street address, and a full name beside an address on a page anyone
// can scrape is a different object from a name spoken at a door.
export interface ListingOwner {
  // The first word of the name the owner typed, which is not reliably a given
  // name: profiles has one full_name column, and a name written
  // family-name-first starts with the family name. Said plainly rather than
  // called a first name, because this product is for international students.
  given_name: string | null;
  // The first of the month the account was opened.
  member_since: string;
  // Already derivable from the public properties table, which grants
  // landlord_id to anyone; here so a student does not have to derive it.
  active_listings: number;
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
// One event on one person's own account record. The log holds no names and no
// email addresses, and no column that could hold one: a record of a withdrawal
// that wrote down what was withdrawn would defeat the withdrawal. The other
// party is not named here, not even by id; who they are comes from the
// booking, to whoever is entitled to read it, under the same gate as
// everything else. Absent on a server that has not run 010.
export interface AccountEvent {
  kind:
    | "booking_created"
    | "booking_cancelled"
    | "booking_completed"
    | "contact_withdrawn"
    | "listing_retired";
  // Only a withdrawal has a reason, and only these two exist. Same precedence
  // as 008 and 009: 'cancelled' wins when both hold.
  reason: "cancelled" | "retention_elapsed" | null;
  // Who caused it, without saying who they are. 'rabbitnest' means the product
  // did it rather than a person, which is what a withdrawal always is.
  actor_role: "subject" | "counterparty" | "rabbitnest";
  booking_id: string | null;
  property_id: string | null;
  occurred_at: string;
  // True for an event that was written down at the moment it happened. False
  // for the clock's own withdrawal, which is computed from the viewing time
  // because nothing in this product executes at the instant a window closes.
  // The product says which kind a reader is looking at rather than letting a
  // derived row pass for a recorded one.
  recorded: boolean;
}
