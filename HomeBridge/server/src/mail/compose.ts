// Turning a notice into a message a person receives.
//
// A notice is a row in public.notifications. The row is written inside the same
// SECURITY DEFINER function that changed the booking, so it exists exactly when
// the change committed. Until now that was the end of it: a landlord learned
// that a student had asked to view his room only if he happened to open the
// site. This file is the first half of telling him.
//
// Three rules hold across this folder, and this file carries the third one.
//
//  1. Nothing here is called inside the request that wrote the row. See
//     deliver.ts, which will only run a send after the response has finished.
//  2. The row is the record and the message is a copy. Nothing in this folder
//     writes to, updates or removes a notification, so a send that fails leaves
//     the recipient's notice exactly where it was.
//  3. One address per person, and the other party's contact details do not go
//     in the body.
//
// The third rule is the one most easily lost later, so it is structural rather
// than a comment. Two things enforce it:
//
//  * composeNotice takes the recipient's own address and nothing else about any
//    person. There is no parameter through which a second person's name, email
//    or telephone number could be passed, so a later edit cannot quietly add
//    one to the template.
//  * The stored body is still checked, because the body is written by a
//    migration and a migration can be edited. findContactDetails reads it, and
//    composeNotice refuses a body that carries an email address or a telephone
//    number.
//
// The reason is a retention window. The database takes the student's name and
// email back off the landlord's appointments page when the window closes. A
// message sitting in an inbox outlives any window the database enforces, so a
// contact detail copied into a message is a contact detail the product can no
// longer stand behind. The message therefore carries the fact that something
// happened and sends the reader to the site to read the rest.
export type Notice = {
  kind: string;
  title: string;
  body: string;
};
export type MailMessage = {
  to: string;
  subject: string;
  text: string;
};
// Thrown when a body carries something the product cannot promise to take back
// later. It is deliberately not an HttpError: nobody waiting on a request ever
// sees this, because nothing in this folder runs inside a request.
export class ContactDetailInBody extends Error {
  constructor(public found: string[]) {
    super(
      `A notice body carries contact details and was not sent as written: ${found.join(", ")}`,
    );
    this.name = "ContactDetailInBody";
  }
}
// An email address, written the way a person writes one.
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;
// A telephone number, written any of the ways a person writes one: seven or
// more digits in a run that may carry spaces, brackets, dots or dashes.
//
// Seven is the shortest real subscriber number. The bodies this guard protects
// carry rents, bedroom counts, dates and times, none of which reach seven
// digits in a single run, and the test beside this file reads every body in
// the migrations to keep that true. A date written 2026-12-29 would reach it,
// so a run that is only a date or a clock time is not a telephone number.
const PHONE = /\+?\d(?:[\d\s().-]*\d)?/g;
const DATE_OR_TIME = /^\d{4}-\d{2}-\d{2}(?:[T\s]\d{2}:\d{2}(?::\d{2})?)?$/;
export function findContactDetails(text: string): string[] {
  const found: string[] = [];
  for (const m of text.match(EMAIL) ?? []) found.push(m);
  for (const m of text.match(PHONE) ?? []) {
    const run = m.trim().replace(/[.\-\s]+$/, "");
    if (DATE_OR_TIME.test(run)) continue;
    if ((run.match(/\d/g) ?? []).length >= 7) found.push(run);
  }
  return found;
}
// The one place a message is built. Everything the reader is told comes from
// the notice the database already wrote and from this template.
export function composeNotice(
  notice: Notice,
  to: string,
  site: string,
): MailMessage {
  const found = findContactDetails(notice.body);
  if (found.length) throw new ContactDetailInBody(found);
  return {
    to,
    subject: notice.title,
    text: [
      notice.body,
      "",
      `Open RabbitNest to read this on the site: ${site}`,
      "",
      "RabbitNest sent this because something changed on a viewing you are part of.",
    ].join("\n"),
  };
}
// Used when composeNotice refused the body. The reader is still told that
// something changed and where to read it, because rule 2 says the notice is the
// record: refusing to send anything at all would turn a wording problem into a
// person who was never told. The title is checked too, and if that also carries
// contact details the reader gets the shape of the event and nothing more.
export function composeTitleOnly(
  notice: Notice,
  to: string,
  site: string,
): MailMessage {
  const safeTitle = findContactDetails(notice.title).length
    ? "Something changed on a viewing"
    : notice.title;
  return {
    to,
    subject: safeTitle,
    text: [
      `${safeTitle}.`,
      "",
      `The details are on the site, not in this message: ${site}`,
    ].join("\n"),
  };
}
