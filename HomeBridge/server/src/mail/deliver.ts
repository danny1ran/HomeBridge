// When a message is sent, and what happens when sending fails.
//
// This file carries rules 1 and 2 from compose.ts, and like rule 3 they are
// structural rather than advisory.
//
// Rule 1, never send inside the request that wrote the row. deliverAfterResponse
// returns void. There is no promise for a route handler to await, even by
// accident, and the work is hung off the response's own "finish" event, so the
// first thing that can possibly happen is the reader getting their answer. A
// booking that succeeded must not look slow because a mail host is slow, and a
// mail host that is down must not turn a successful booking into a spinner.
//
// Rule 2, the row is the record and the message is a copy. Nothing in this file
// writes to, updates or removes a notification. A send that throws is caught
// here, written to the log, and goes no further: the reader's notice is still
// in the table and still on their notices page, which is where the product
// promised it would be. Losing the message must never cost the record.
import type { Response } from "express";
import {
  ContactDetailInBody,
  composeNotice,
  composeTitleOnly,
  type Notice,
} from "./compose.js";
import type { Sender } from "./transport.js";
// What a send needs: one notice and one address, the recipient's own. Resolving
// it is somebody else's job, because resolving it is the part that needs
// elevated access to the database. See resolveRecipientForBooking below.
export type Addressed = { notice: Notice; to: string };
export type Lookup = () => Promise<Addressed | null>;
export function deliverAfterResponse(options: {
  res: Response;
  lookup: Lookup;
  sender: Sender;
  site: string;
  log?: (line: string) => void;
}): void {
  const log = options.log ?? console.log;
  const run = () => {
    void (async () => {
      try {
        const addressed = await options.lookup();
        // Nothing to send is a normal outcome, not a failure. It is what
        // happens when no address can be resolved, which is the state of the
        // product until whoever runs the deployment configures one.
        if (!addressed) return;
        let message;
        try {
          message = composeNotice(addressed.notice, addressed.to, options.site);
        } catch (e) {
          if (!(e instanceof ContactDetailInBody)) throw e;
          // The body was refused. The reader is still told that something
          // changed, because rule 2 means the notice is the record and a
          // wording problem must not become a person who was never told.
          log(`RabbitNest mail: ${e.message}`);
          message = composeTitleOnly(
            addressed.notice,
            addressed.to,
            options.site,
          );
        }
        await options.sender.send(message);
      } catch (e) {
        // Deliberately the end of the line. The notice is in the table either
        // way, and nothing above this point is waiting on the answer.
        log(
          `RabbitNest mail: sending failed over ${options.sender.name}, the notice is unaffected: ${e instanceof Error ? e.message : String(e)}`,
        );
      }
    })();
  };
  // Called after the response had already finished, which a later refactor
  // could easily do. Still never inside the request, so still correct.
  if (options.res.writableEnded) run();
  else options.res.once("finish", run);
}
// Reading the notice and the landlord's address needs more than the student's
// own token: row-level security lets a recipient read their own notices and
// nobody else's, and that is the right design and is not being changed here.
// So this needs a key that belongs to whoever runs the deployment.
//
// Until one is configured the product resolves no address and sends nothing,
// which is why the default sender says so instead of claiming success. The
// shape below is what a configured deployment uses.
export type Database = {
  from(table: string): {
    select(columns: string): {
      eq(
        column: string,
        value: string,
      ): {
        maybeSingle(): Promise<{ data: Record<string, unknown> | null }>;
        order(
          column: string,
          options: { ascending: boolean },
        ): {
          limit(n: number): {
            maybeSingle(): Promise<{ data: Record<string, unknown> | null }>;
          };
        };
      };
    };
  };
};
// Named for what it resolves and not for who it used to resolve. It reads the
// newest notice written against one booking and the address of whoever that
// notice is addressed to, and it does not know or care which side of the
// viewing that is. A booking tells the landlord; a cancellation tells the other
// participant, whichever one did not click, because add_notice has already
// worked that out inside the transaction that made the change. The first
// version of this was called resolveLandlordForBooking, which was true of the
// only route that called it and became a lie the moment a second route did.
export function resolveRecipientForBooking(
  db: Database | null,
  bookingId: string,
): Lookup {
  return async () => {
    if (!db) return null;
    const notice = (
      await db
        .from("notifications")
        .select("kind,title,body,recipient_id")
        .eq("booking_id", bookingId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle()
    ).data;
    if (!notice) return null;
    // The address is the recipient's own, read from the recipient's own row.
    // Nobody else's row is read here, which is rule 3 at the other end: there
    // is no second person's record in scope to copy anything out of.
    const profile = (
      await db
        .from("profiles")
        .select("email")
        .eq("id", String(notice.recipient_id))
        .maybeSingle()
    ).data;
    const to = typeof profile?.email === "string" ? profile.email : "";
    if (!to) return null;
    return {
      to,
      notice: {
        kind: String(notice.kind),
        title: String(notice.title),
        body: String(notice.body),
      },
    };
  };
}
