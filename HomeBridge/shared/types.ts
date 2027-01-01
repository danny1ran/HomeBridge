export interface Property {
  id: string;
  landlord_id: string;
  title: string;
  description: string;
  city: string;
  kijiji_url?: string | null;
  marketplace_url?: string | null;
  ad_prices?: {url:string;rent:number;observed_at:string}[];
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
  // Present only on GET /api/listings, the landlord's own dashboard, and then
  // holding at most one row: the id of one live viewing time still in the
  // future, or nothing at all. It answers one question, "can a student book
  // this today", and carries no time, because the only reader is a warning
  // that counts the rows. Absent on every other route, which is why it is
  // optional and why hasBookableTime treats absent as "not asked".
  viewing_slots?: { id: string }[];
}
export interface Profile {
  id: string;
  full_name: string;
  email: string;
  role: "student" | "landlord";
  preferred_timezone: string;
  // When this person ran the pseudonymisation procedure, if they ever did. It
  // records THAT IT RAN and not that the row currently holds a placeholder:
  // 001 lets anyone change their own full_name, and nothing stops them typing
  // a new one afterwards. Absent on a server that has not run 012.
  withdrawn_at?: string | null;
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
  // When 012's procedure ran on the student's account, or null if it never
  // did, under the same gate as the name and the address above: null whenever
  // those are null. It is the fact behind the card's row saying that the
  // address beside it is a placeholder nothing can be delivered to, and it is
  // the fact rather than the fingerprint of it, which is what the card read
  // before. Absent on a server that has not run 018, where the row is simply
  // not drawn. It does NOT mean the row currently holds a placeholder name:
  // 012 part A is explicit that a person may type a new name afterwards. The
  // address is the part that cannot be typed back.
  student_withdrawn_at?: string | null;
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
  // The mirror of student_withdrawn_at, governed by the same clause in the
  // same function and differing only by which id is compared with auth.uid().
  landlord_withdrawn_at?: string | null;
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
    | "listing_retired"
    // The account's name and email were overwritten with placeholders, by the
    // person themselves. The only event here that is not about a booking, and
    // the only act in this product that genuinely overwrites anything: see
    // 013_pseudonymise.sql. Absent on a server that has not run 012.
    | "account_pseudonymised";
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
// One note its author wrote about what happened at a viewing, kept for her and
// read by nobody. The product has no operator, so nothing is sent anywhere and
// nothing is reviewed: see 012_safety_reports.sql and client/src/report-page.tsx,
// which says so on the page before the box. The row does not name the person
// it is about, not even by id. If the author wants the name kept she writes it
// in the body herself, which the page tells her, with the reason. Absent on a
// server that has not run 011.
export interface SafetyReport {
  id: string;
  kind:
    | "not_as_described"
    | "asked_for_money"
    | "frightened_or_pressured"
    | "did_not_turn_up"
    | "other";
  body: string;
  booking_id: string | null;
  property_id: string | null;
  created_at: string;
}
// What pseudonymise_my_account() answers: the row before and after, and the
// counts of what survived. It is returned so that the person can be shown what
// the procedure did on their own screen, and so that a round claiming the
// procedure runs can show the row either side of it rather than assert it.
// `already` is true when the name is already the placeholder, which is the
// re-runnable branch. Absent on a server that has not run 012.
export interface Withdrawal {
  already: boolean;
  withdrawn_at: string | null;
  before?: { full_name: string; email: string };
  after?: { full_name: string; email: string };
  bookings_kept?: number;
  properties_kept?: number;
  notices_kept?: number;
  account_events_kept?: number;
  reports_kept?: number;
  // What the withdraw route did with the photographs, which the function
  // itself cannot do: no SQL in this project can remove a storage object, so
  // the route removes them around it, under the person's own token, and counts
  // both outcomes. See 020_photograph_sweep.sql. Only the files of listings
  // already off the site are touched, so a kept count of zero does not mean
  // every photograph is gone. Absent on a server that has not run 020.
  photographs_removed?: number;
  photographs_kept?: number;
}
// One line of one conversation about one viewing. The sender's name is
// resolved when the thread is read and never stored, which is why a person who
// pseudonymises their account reads as "Withdrawn account" here from the
// instant they do it: see 014_booking_messages.sql part F. Absent on a server
// that has not run 013.
export interface BookingMessage {
  id: string;
  // Whether this reader wrote it. The thread never says "you" about anybody
  // else and never resolves the other party to a first name.
  mine: boolean;
  sender_name: string;
  body: string;
  created_at: string;
}
// What booking_thread() answers. `open` is the contact-retention gate, which is
// the same clause that governs the two names on the appointments page: a
// viewing that was cancelled, or one whose slot ended more than 30 days ago,
// answers false and no messages, because by then there are none to answer with.
// "There is nothing here yet" and "this is closed" are different sentences and
// the page says the right one. `swept` is how many closed threads this read
// removed, which is how the 30-day arm actually runs in a product with no
// scheduler.
export interface BookingThread {
  open: boolean;
  messages: BookingMessage[];
  swept: number;
}
