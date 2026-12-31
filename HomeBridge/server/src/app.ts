import express, {
  type Request,
  type Response,
  type NextFunction,
} from "express";
import cors from "cors";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import {
  createClient,
  type SupabaseClient,
  type User,
} from "@supabase/supabase-js";
import { z } from "zod";
import {
  bookingMessageSchema,
  filtersSchema,
  propertyPatchSchema,
  propertySchema,
  profileSchema,
  reportSchema,
  slotSchema,
  uuid,
} from "../../shared/validation.js";
import { sniffImageType } from "../../shared/image-sniff.js";
import { canonicalCity } from "../../shared/cities.js";
import {
  chooseSender,
  deliverAfterResponse,
  resolveRecipientForBooking,
  type Database,
  type Sender,
} from "./mail/index.js";
type AuthRequest = Request & { db: SupabaseClient; user: User };
class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
// Said when the request never reached the database, or came back from
// something that is not it. Nothing the reader types can change this.
const UNREACHABLE =
  "RabbitNest cannot reach its database at the moment. This is a problem at our end, not with anything you entered. Please try again shortly.";
// Said when the uploaded file's own first bytes are not one of the three image
// types the bucket takes. The reader is told what the file really is in the
// only terms that help: it is not one of the three.
const NOT_AN_IMAGE =
  "That file is not a JPEG, PNG or WebP image. RabbitNest read its first bytes rather than trusting its name, and they do not match any of the three. It has been removed and no listing shows it.";
// Said when the same check refused the file but the bucket would not give it
// up. Removing an object needs a select policy on storage.objects that 001
// never wrote, so on a database older than 008 every remove() silently deletes
// nothing, including the one behind DELETE /api/images/:id. The listing is
// still safe: the row that would put the file on it was refused. The file is
// not gone, and saying otherwise would be a lie.
const NOT_AN_IMAGE_KEPT =
  "That file is not a JPEG, PNG or WebP image. RabbitNest read its first bytes rather than trusting its name, and they do not match any of the three, so no listing shows it. The file could not be removed from storage: whoever runs this site needs to apply supabase/migrations/009_contact_window.sql.";
// Said when a landlord pressed Remove and the bucket would not give the file
// up. This is the same silent failure NOT_AN_IMAGE_KEPT describes, on the route
// a landlord actually presses, and two rounds ago the route answered 204 to it:
// the row went, the file stayed publicly readable, and the landlord was told it
// worked. One round ago it answered 502 and said so, but the row had already
// gone, so the photograph was off the listing, still public, and no longer
// reachable by the only control that removes a file. Now nothing moves at all,
// and the first sentence says that instead of the comfortable opposite.
// Removing a photo is a real deletion and may be called one; what this message
// will not do is call it one when it did not happen.
const PHOTO_FILE_KEPT =
  "That photo is still on your listing. The file itself could not be removed from storage, and RabbitNest will not take a photograph off a listing while its file can still be opened by anyone holding the address, so nothing was changed and you can press Remove again. Whoever runs this site needs to apply supabase/migrations/009_contact_window.sql.";
// Said when 001's https-only check refuses a photograph row. Measured on an
// http install: PostgREST answers
//
//   {"code":"23514","details":null,"hint":null,"message":"new row for relation
//    \"property_images\" violates check constraint
//    \"property_images_image_url_check\""}
//
// and until this line the reader got the 23514 fallback, "One of these values
// is outside the range this field allows", about a photograph they chose, for a
// rule that is about the site's own address and that they cannot do anything
// at all about. The check itself is the owner's line in 001 and is not touched
// here: only what a person is told when it fires.
const IMAGE_URL_NOT_HTTPS =
  "RabbitNest could not put that photograph on your listing. This database only accepts photograph addresses that begin with https, and this site is serving its files over http. Nothing was added to your listing and nothing you already had was changed. Whoever runs this site needs to serve it over https.";
// Said when the database has no latitude and longitude columns, so it is
// older than supabase/migrations/003_coordinates.sql.
const MISSING_COORDINATES =
  "RabbitNest cannot save listings yet: its database is missing the map pin columns. Whoever runs this site needs to apply supabase/migrations/003_coordinates.sql. This is a problem at our end, not with anything you entered.";
// Said for every other column PostgREST cannot find, and it is the same fault
// as MISSING_COORDINATES with a different column in it. The map pin got its own
// sentence because the file to apply can be named exactly; for any other column
// the file cannot be named from here, so this says to apply them all.
//
// Measured on a database missing supabase/migrations/005_owner_ads.sql, which
// is a database anybody gets by following this repository's own installation
// instructions, because neither README.md nor START-HERE.md has ever listed
// that file. A landlord pressing Publish on his first listing gets
//
//   {"code":"PGRST204","details":null,"hint":null,"message":"Could not find
//    the 'kijiji_url' column of 'properties' in the schema cache"}
//
// because the create form sends both ad links on every listing, as null when
// empty, and PostgREST refuses a column it does not have whatever the value is.
// Until this sentence existed that fell through to the generic 400 and told him
// to check entries that were correct and that he could not change.
//
// The column is named because whoever runs the site needs the one fact that
// helps. It is lifted out of PostgREST's sentence by pattern and not passed
// through whole, so only a column name can ever reach the page.
const missingColumn = (message: string) => {
  const named = /'([A-Za-z0-9_]+)' column/.exec(message)?.[1];
  return `RabbitNest cannot save or load this yet: its database is missing ${named ? `the ${named} column` : "a column"} that this site asks for. Whoever runs this site needs to apply every file in supabase/migrations once each, in order. This is a problem at our end, not with anything you entered.`;
};
// Said when the file store answered and refused. DELETE /api/images/:id asks
// the bucket before it touches the row, and both of those calls come back
// through this function, so a refusal from storage is read here by a function
// written for PostgREST. Measured on 29 December 2026 by handing result() the
// error shapes @supabase/storage-js 2.119.0 builds:
//
//   { code: "AccessDenied", message: "new row violates row-level security
//     policy" }      -> 400 "Unable to save or load this request. Check your
//                       entries and try again."
//   { statusCode: "403", message: "Object not found" }
//                    -> 503 "RabbitNest cannot reach its database"
//
// The first is the worse of the two and it is the one a landlord meets: he
// pressed Remove on a photograph, the bucket refused, and the product told him
// to check what he had typed. He typed nothing. The path in that request was
// built by the product out of his own account id and the listing id, and the
// refusal is about the bucket's rules, which he cannot see and cannot change.
// The second is wrong in a smaller way: the database was never asked, and it
// is not the thing that said no.
//
// What this sentence may not do is say the photograph went. The route changes
// nothing until the bucket has given the file up, so "nothing was changed" is
// the measured state and not a reassurance.
const STORAGE_REFUSED =
  "RabbitNest could not change the photographs on this listing: its file storage refused the request, so nothing was changed and you can try again. This is a problem at our end, not with anything you entered.";
export function result<T>(r: {
  data: T;
  error: {
    code?: string;
    message: string;
    details?: string | null;
    // Supabase Storage puts the HTTP status it answered with here. PostgREST
    // has no such field, so a value in it is how this function knows the
    // answer came from the file store and not from the database.
    statusCode?: string;
  } | null;
}): T {
  if (r.error) {
    const e = r.error;
    // Storage before anything else, because a storage error can look like a
    // database one from here. Postgres and PostgREST both name what they
    // objected to with a code of a known shape: a five-character SQLSTATE such
    // as `23514` or `P0001`, or one of PostgREST's own `PGRST###`. Supabase
    // Storage names its failures in words instead (`AccessDenied`,
    // `NoSuchKey`, `ResourceAlreadyExists`), and carries `statusCode`. Either
    // tell means nothing below this line can translate it, because nothing
    // below this line is about the file store.
    if (
      e.statusCode !== undefined ||
      // A code of "" is postgrest-js reporting that the fetch itself failed,
      // measured by tests/outage.test.ts against a port nothing listens on. It
      // is an absent code, not a storage one, and it belongs to UNREACHABLE
      // below. Caught here by running the suite and not by reading this line.
      (!!e.code && !/^(?:[0-9A-Z]{5}|PGRST\d{3})$/.test(e.code))
    )
      throw new HttpError(502, STORAGE_REFUSED);
    // PostgREST always names what it objected to, either an SQLSTATE or one of
    // its own PGRST codes. An error with no code at all did not come from the
    // database: the connection failed, or a proxy answered in its place. That
    // is not a bad request, and the reader must not be told to check entries
    // they cannot fix.
    if (!e.code) throw new HttpError(503, UNREACHABLE);
    // PostgREST answers PGRST204 when the request names a column the database
    // does not have. That is a migration this install has not applied, and it
    // is never anything the reader typed: no form on this site can name a
    // column, so a 400 asking them to check their entries is false about whose
    // fault it is and gives them nothing they can act on. So every PGRST204 is
    // 503 and "a problem at our end", whichever column it is.
    //
    // This was scoped to latitude and longitude, and a database missing any
    // other column fell through to the generic 400 at the bottom of this
    // function. That is how a landlord on a stock install was told to check
    // correct entries when the real cause was a missing kijiji_url column. The
    // map pin keeps its own sentence because its migration can be named
    // exactly; see missingColumn above for the rest.
    if (e.code === "PGRST204")
      throw new HttpError(
        503,
        /latitude|longitude/.test(e.message)
          ? MISSING_COORDINATES
          : missingColumn(e.message),
      );
    // A check constraint rejected a value. Postgres names the constraint it
    // tripped over, which tells the caller nothing, so say what the rule is
    // where the form cannot state it first.
    if (e.code === "23514")
      throw new HttpError(
        400,
        e.message.includes("properties_active_needs_pin")
          ? "A listing can only be active with a map pin. Open the listing, click the map where the home is, and save."
          : e.message.includes("viewing_slots_check")
            ? "A viewing can last at most four hours, and must end after it starts."
            : e.message.includes("properties_status_check")
              ? "That is not a listing status this site recognises."
              : e.message.includes("property_images_image_url_check")
                ? IMAGE_URL_NOT_HTTPS
                : "One of these values is outside the range this field allows.",
      );
    // An exclusion-constraint violation is a conflict, the same as a unique one.
    if (e.code === "23P01")
      throw new HttpError(
        409,
        "That time overlaps a viewing you have already published for this property.",
      );
    throw new HttpError(
      e.code === "23505" ? 409 : e.code === "42501" ? 403 : 400,
      e.code === "23505"
        ? e.message === "This slot has already been booked"
          ? "This slot has already been booked. Choose another time."
          : "That record already exists. Please refresh."
        : e.code === "42501"
          ? "You do not have permission for this action."
          : e.code === "P0001"
            ? // Every P0001 in this database is a sentence one of our own
              // migrations raised, so the message may be passed through. What
              // was being thrown away is DETAIL, and 017 is the proof: it
              // raises 'RabbitNest removes a photograph's file before its row'
              // with the whole explanation in DETAIL, and this line used to
              // print only the first half. Measured against the real stack,
              // PostgREST DOES carry it:
              //
              //   {"code":"P0001","details":"property_images <id> still points
              //    at property-images/<path>. ...","message":"RabbitNest
              //    removes a photograph's file before its row"}
              //
              // which is the opposite of Supabase Storage, which keeps only
              // `message` and is why the 24-photograph ceiling cannot speak
              // through DETAIL at all. Where the helpful half survives
              // transport, say it.
              e.details
              ? `${e.message}${/[.!?]$/.test(e.message) ? "" : "."} ${e.details}`
              : e.message
            : "Unable to save or load this request. Check your entries and try again.",
    );
  }
  return r.data;
}
export function createApp(config: {
  url: string;
  key: string;
  origins: string[];
  // How a notice reaches a person who is not looking at the site. All three
  // are optional and all three default to doing nothing, so a deployment that
  // configures none of them behaves exactly as it did before: the notice is
  // written, it is on the recipient's notices page, and no message is sent.
  // See server/src/mail/compose.ts for the three rules this path holds to.
  sender?: Sender;
  site?: string;
  mailDb?: Database | null;
}) {
  const app = express();
  app.disable("x-powered-by");
  app.use(helmet());
  app.use(cors({ origin: config.origins }));
  app.use(express.json({ limit: "100kb" }));
  app.use(
    "/api",
    rateLimit({
      windowMs: 60_000,
      limit: 120,
      standardHeaders: "draft-8",
      legacyHeaders: false,
    }),
  );
  const sender = config.sender ?? chooseSender();
  const site =
    config.site ?? process.env.RN_SITE_URL ?? "https://rabbitnest.app";
  // Reading a notice that belongs to somebody else, and that person's own
  // address, needs more than the caller's token: row-level security lets a
  // recipient read their own notices and nobody else's, which is the right
  // design and is not changed here. So it needs a key belonging to whoever
  // runs the deployment. Without one this is null, nothing is resolved and
  // nothing is sent.
  const mailDb =
    config.mailDb === undefined
      ? sender.name !== "off" && process.env.SUPABASE_SERVICE_ROLE_KEY
        ? (createClient(config.url, process.env.SUPABASE_SERVICE_ROLE_KEY, {
            auth: { persistSession: false, autoRefreshToken: false },
          }) as unknown as Database)
        : null
      : config.mailDb;
  const client = (token?: string) =>
    createClient(config.url, config.key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: token
        ? { headers: { Authorization: `Bearer ${token}` } }
        : undefined,
    });
  const auth = async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
      if (!token) throw new HttpError(401, "Please log in.");
      const db = client(token);
      const { data, error } = await db.auth.getUser(token);
      // An outage is not an expired session. Sending a logged in reader to a
      // login page that cannot work either is the worst of both.
      if (error && (error.status === 0 || !error.status))
        throw new HttpError(503, UNREACHABLE);
      if (error || !data.user)
        throw new HttpError(401, "Your session expired. Please log in again.");
      Object.assign(req, { db, user: data.user });
      next();
    } catch (e) {
      next(e);
    }
  };
  const role =
    (required: string) =>
    async (req: Request, _res: Response, next: NextFunction) => {
      try {
        const r = req as unknown as AuthRequest;
        const p = result(
          await r.db
            .from("profiles")
            .select("role")
            .eq("id", r.user.id)
            .single(),
        );
        if (p?.role !== required)
          throw new HttpError(403, `${required} account required.`);
        next();
      } catch (e) {
        next(e);
      }
    };
  app.get("/api/health", (_req, res) => res.json({ ok: true }));
  // THE BROWSE LIST SHIPS ONE PHOTOGRAPH A CARD, NOT TWENTY-FOUR ROWS OF THEM.
  //
  // Measured on 30 December 2026 against all twenty migrations in a clean
  // database, 200 active listings with 24 image rows each, fictional data:
  // `*,property_images(*)` answered 2,566,291 bytes, of which 2,299,800 bytes
  // (89.6 per cent) were image rows. The browse card reads exactly one of them,
  // `p.property_images[0]?.image_url`, client/src/components.tsx:332, and there
  // is no other reader of this route that touches a second. Narrowed to one
  // ordered row of two columns the same answer is 317,291 bytes, 87.6 per cent
  // less, with every card still holding its photograph.
  //
  // `created_at asc` is what makes it a cover rather than a coin toss. The
  // unordered embed this replaces had no order at all, so `[0]` was whichever
  // row the database handed back; the oldest upload is at least the same
  // photograph on every request. It is NOT a landlord-chosen cover: nothing in
  // this product lets him pick one, and this route is not the place to invent
  // that.
  //
  // What it does not do: it saves JSON and not photographs. One 5 MiB original
  // is twice the whole saving, and the listing page below still serves all 24
  // at full size because a student looking at a room needs all 24. The two
  // routes that have the same shape, /api/listings and /api/saved, are left
  // alone here and named in ROUND-EGRESS.md with their own figures.
  app.get("/api/properties", async (req, res) => {
    const f = filtersSchema.parse(req.query);
    let q = client()
      .from("properties")
      .select("*,property_images(id,image_url)")
      .order("created_at", { referencedTable: "property_images", ascending: true })
      .limit(1, { referencedTable: "property_images" })
      .eq("status", "active");
    // ONE QUESTION, ASKED HERE AND ON THE MAP, and this line used to ask a
    // different one. It was `%city%`, a substring, which found a listing saved
    // as "Toronto, ON" that the map could not draw and matched "North York" and
    // "York University" for a query of "York"; the map and the homepage city
    // cards compared the trimmed, lower-cased value exactly. An `ilike` with no
    // wildcard in the pattern IS that same case-insensitive equality, so both
    // surfaces now answer "is this listing in this city?" the same way, against
    // a value shared/validation.ts normalises when it is written. The wildcards
    // are still stripped from the query so no student can inject one.
    if (f.city) {
      const wanted = canonicalCity(f.city) ?? f.city.trim();
      q = q.ilike("city", wanted.replace(/[%_]/g, ""));
    }
    if (f.university) q = q.eq("university", f.university);
    if (f.min !== undefined) q = q.gte("monthly_rent", f.min);
    if (f.max !== undefined) q = q.lte("monthly_rent", f.max);
    if (f.room_type) q = q.eq("room_type", f.room_type);
    if (f.bedrooms !== undefined) q = q.eq("bedrooms", f.bedrooms);
    if (f.available) q = q.lte("available_from", f.available);
    q =
      f.sort === "newest"
        ? q.order("created_at", { ascending: false })
        : q.order("monthly_rent", { ascending: f.sort === "price-low" });
    res.json(result(await q.limit(200)));
  });
  app.get("/api/properties/:id", async (req, res) => {
    const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
    const p = result(
      await client(token)
        .from("properties")
        .select("*,property_images(*),ad_prices(url,rent,observed_at)")
        .order("observed_at", {
          referencedTable: "ad_prices",
          ascending: false,
        })
        .limit(100, { referencedTable: "ad_prices" })
        .eq("id", uuid.parse(req.params.id))
        .maybeSingle(),
    );
    if (!p) throw new HttpError(404, "Property not found.");
    res.json(p);
  });
  app.get("/api/properties/:id/slots", async (req, res) =>
    res.json(
      result(
        await client().rpc("available_slots", {
          p_property: uuid.parse(req.params.id),
        }),
      ),
    ),
  );
  // The public tier of the owner's identity: the first word of their name, the
  // month their account was opened, and how many active listings they have.
  // Deliberately above the auth middleware, because a student deciding whether
  // to book has usually not signed in yet, and the decision this answers is
  // whether to go to a stranger's address at all.
  //
  // A token is passed on when there is one, and not required. The function
  // behind this repeats the property_read policy by hand, so the owner of a
  // retired listing and a student who has booked at one still get an answer
  // while a stranger does not; that distinction only exists if the reader's own
  // token reaches the database.
  app.get("/api/properties/:id/owner", async (req, res) => {
    const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
    const rows = result(
      await client(token).rpc("listing_owner", {
        p_property: uuid.parse(req.params.id),
      }),
    );
    // No rows is the function saying this reader may not see the listing, or
    // that there is no such listing. Neither is an error and neither is told
    // apart here, for the same reason GET /api/properties/:id answers 404 to
    // both: saying which would confirm that an id exists.
    const owner = Array.isArray(rows) ? rows[0] : rows;
    if (!owner) throw new HttpError(404, "Property not found.");
    res.json(owner);
  });
  app.use("/api", auth);
  app.get("/api/profile", async (req, res) => {
    const r = req as unknown as AuthRequest;
    res.json(
      result(
        await r.db.from("profiles").select("*").eq("id", r.user.id).single(),
      ),
    );
  });
  app.patch("/api/profile", async (req, res) => {
    const r = req as unknown as AuthRequest;
    res.json(
      result(
        await r.db
          .from("profiles")
          .update(profileSchema.parse(req.body))
          .eq("id", r.user.id)
          .select()
          .single(),
      ),
    );
  });
  // THE LANDLORD'S OWN LISTINGS KEEP EVERY PHOTOGRAPH, and that is deliberate.
  //
  // This route has the browse list's shape and is NOT the browse list's case.
  // Two pages load it. landlord-pages.tsx:32 draws a card and reads
  // property_images[0]. landlord-pages.tsx:140 loads THE SAME ROUTE for the
  // edit page, finds the one listing in the answer, and :471 maps over EVERY
  // image row: one <img> and one "Remove photo" button each. There is no other
  // screen in this product that lists a listing's photographs. Bound this embed
  // to one row and a landlord with 24 photographs can see and remove exactly
  // one of them.
  //
  // So only the columns narrow. Measured on 30 December 2026 against all twenty
  // migrations in a clean database, ten listings of 24 photographs each,
  // fictional data: `property_images(*)` answered 128,301 bytes, of which
  // 114,990 (89.63 per cent) were image rows. Narrowed to the two columns the
  // edit page reads, `id` and `image_url`, the same answer is 74,641 bytes,
  // 41.82 per cent less, with all 240 photographs still in it. `storage_path`
  // is dropped because no client reads it off a response: DELETE /api/images/:id
  // looks it up server side from the image id, app.ts:580.
  //
  // AND ONE THING IS ADDED BACK, DELIBERATELY, AFTER BEING PRICED.
  //
  // `viewing_slots(id)`, filtered to a live time still in the future and
  // limited to one row. It exists so the landlord's card can warn that a
  // listing has no bookable time, the way it already warns that a listing has
  // no map pin. Without it the card cannot know: nothing else in this response
  // mentions a viewing time.
  //
  // Adding rows back to a response another round narrowed needs a number, so
  // here is the number, measured on 30 December 2026 against the real route and
  // the real local database, with the route's body proved byte-identical to the
  // same select re-serialised the way res.json re-serialises it. The widest
  // landlord in that database holds 120 listings: 82,565 bytes narrow and
  // 84,845 wide, +2,280 bytes, +2.76 per cent. A seeded fixture landlord of
  // eight listings and thirty photographs: 12,072 to 12,584, +512, +4.24 per
  // cent. The ceiling is arithmetic rather than hope: one embedded row of one
  // uuid costs 64 bytes and an empty array costs 19, so the worst this can ever
  // add is 64 bytes a listing no matter how much data arrives. The narrowing
  // above saved 53,660 bytes on ten listings; this spends at most 640 on the
  // same ten, which is 1.2 per cent of it. `limit(1)` is what keeps that true:
  // a landlord with a hundred published times still carries one id.
  app.get("/api/listings", role("landlord"), async (req, res) => {
    const r = req as unknown as AuthRequest;
    res.json(
      result(
        await r.db
          .from("properties")
          .select("*,property_images(id,image_url),viewing_slots(id)")
          .eq("landlord_id", r.user.id)
          // Both filters are on the embedded table, so they narrow the viewing
          // times and never the listings: a listing with no live future time
          // still comes back, carrying an empty array, which is the whole
          // point. Filtering the parent here would hide the dead ends from the
          // only page that can fix them.
          .eq("viewing_slots.removed", false)
          .gt("viewing_slots.start_time", new Date().toISOString())
          .limit(1, { referencedTable: "viewing_slots" })
          .order("created_at", { ascending: false }),
      ),
    );
  });
  app.post("/api/properties", role("landlord"), async (req, res) => {
    const r = req as unknown as AuthRequest;
    res.status(201).json(
      result(
        await r.db
          .from("properties")
          .insert({ ...propertySchema.parse(req.body), landlord_id: r.user.id })
          .select()
          .single(),
      ),
    );
  });
  app.patch("/api/properties/:id", role("landlord"), async (req, res) => {
    const r = req as unknown as AuthRequest;
    // A PATCH carries only the fields that change. Parsing the whole schema
    // here made every edit resend the entire listing, and an omitted status
    // fell back to its default, quietly republishing an archived listing.
    const patch = propertyPatchSchema.parse(req.body);
    if (!Object.keys(patch).length)
      throw new HttpError(400, "Send at least one field to change.");
    res.json(
      result(
        await r.db
          .from("properties")
          .update(patch)
          .eq("id", uuid.parse(req.params.id))
          .eq("landlord_id", r.user.id)
          .select()
          .single(),
      ),
    );
  });
  app.post("/api/properties/:id/images", role("landlord"), async (req, res) => {
    const r = req as unknown as AuthRequest;
    const p = uuid.parse(req.params.id);
    const { storage_path } = z
      .object({ storage_path: z.string().max(300) })
      .parse(req.body);
    if (
      !storage_path.startsWith(`${r.user.id}/${p}/`) ||
      storage_path.includes("..") ||
      // Only the characters a path this product builds can contain. The three
      // checks together mean the URL below is the configured storage host and
      // one of this landlord's own folders, and nothing else.
      !/^[A-Za-z0-9/._-]+$/.test(storage_path)
    )
      throw new HttpError(403, "Invalid image path.");
    const { data } = r.db.storage
      .from("property-images")
      .getPublicUrl(storage_path);
    // Read the file's own first bytes before the row that puts it on a listing
    // exists. shared/image-sniff.ts runs in the browser too, but that copy is
    // on the uploader's machine and so is not a boundary: it stops the file
    // that is wrong by accident and nothing else. This copy runs here, where
    // the uploader has no say, and it is what the row depends on.
    //
    // What it closes and what it does not. It closes the only path by which a
    // file reaches a listing: no row, no listing, whatever the bytes are. It
    // does NOT stop someone writing their own client against the anon key,
    // uploading to the bucket and never calling this route at all. That object
    // is then publicly readable at its URL and attached to nothing, and
    // closing it needs a rule inside storage that this product has no place to
    // put: there is no service-role key and no edge function. Stated plainly
    // rather than claimed shut.
    let head: Uint8Array;
    try {
      const probe = await fetch(data.publicUrl, {
        headers: { Range: "bytes=0-15" },
        signal: AbortSignal.timeout(5000),
      });
      if (!probe.ok) throw new Error(String(probe.status));
      head = new Uint8Array((await probe.arrayBuffer()).slice(0, 16));
    } catch {
      // Fail closed. An unreadable file is not a checked one, and the row must
      // not be written on the strength of a check that did not happen.
      throw new HttpError(503, UNREACHABLE);
    }
    if (!sniffImageType(head)) {
      // Whether this works depends on the database, so the reader is told
      // which of the two happened rather than the more flattering one.
      //
      // Judged on data and not on error, which is the whole trap: measured
      // against a real Supabase, remove() on a file row-level security hides
      // answers { data: [], error: null }. It reports success having deleted
      // nothing. The rows it did delete come back in data, so an empty data is
      // the only honest signal that the file is still there.
      const removed = await r.db.storage
        .from("property-images")
        .remove([storage_path]);
      throw new HttpError(
        400,
        removed.data?.length ? NOT_AN_IMAGE : NOT_AN_IMAGE_KEPT,
      );
    }
    res
      .status(201)
      .json(
        result(
          await r.db
            .from("property_images")
            .insert({ property_id: p, image_url: data.publicUrl, storage_path })
            .select()
            .single(),
        ),
      );
  });
  app.delete("/api/images/:id", role("landlord"), async (req, res) => {
    const r = req as unknown as AuthRequest;
    const img = result(
      await r.db
        .from("property_images")
        .select("*,properties!inner(landlord_id)")
        .eq("id", uuid.parse(req.params.id))
        .single(),
    );
    if (img.properties.landlord_id !== r.user.id)
      throw new HttpError(403, "Not your image.");
    // THE FILE GOES BEFORE THE ROW, and the order was the other way round until
    // this round. Neither step can join the other in a transaction, so one of
    // them has to fail first, and the question is which failure a landlord can
    // recover from.
    //
    // The old order's own comment said a file left behind "costs some storage
    // and nothing else". Round an earlier change measured what it actually costs. The
    // bucket is public and its URLs do not expire, so the file stays readable
    // by anyone holding the link; and with the row already deleted, this route
    // answers 400, because the select above finds nothing. Measured against the
    // local stack: the photograph was off the listing, still served 200
    // image/png to a request carrying no credentials at all, and the only
    // control in the product that removes a file had nothing left to act on.
    // That state is permanent for the landlord. A broken image on a listing is
    // not: he presses Remove again.
    //
    // So this route now changes nothing until the bucket has given the file up.
    // If it refuses, the row stays, the photograph stays on the listing, and he
    // is told both, which is worse to look at and better for the person in the
    // photograph.
    if (img.storage_path) {
      // Judged on DATA and not on error, for the reason the upload route above
      // gives at length: remove() answers { data: [], error: null } when
      // row-level security hid the object, which is success reported for
      // nothing done.
      const removed = result(
        await r.db.storage.from("property-images").remove([img.storage_path]),
      );
      // An empty list is also what a real Supabase answers for a path that is
      // not there any more, which is this route's own second attempt after a
      // refusal, and a second attempt must not be refused forever. Measured on
      // the local stack: remove() of an absent path answers { data: [], error:
      // null }, and list(folder, { search: file }) answers one entry while the
      // object is there and none after it is gone. So ask which of the two
      // happened rather than guessing, and let an absent file through.
      if (!removed?.length) {
        const cut = img.storage_path.lastIndexOf("/");
        const found = result(
          await r.db.storage
            .from("property-images")
            .list(img.storage_path.slice(0, cut), {
              search: img.storage_path.slice(cut + 1),
              limit: 1,
            }),
        );
        if (found?.length) throw new HttpError(502, PHOTO_FILE_KEPT);
      }
    }
    result(await r.db.from("property_images").delete().eq("id", img.id));
    res.status(204).end();
  });
  app.get("/api/listings/:id/slots", role("landlord"), async (req, res) => {
    const r = req as unknown as AuthRequest;
    res.json(
      result(
        await r.db
          .from("viewing_slots")
          .select("*")
          .eq("property_id", uuid.parse(req.params.id))
          .eq("landlord_id", r.user.id)
          .eq("removed", false)
          .order("start_time"),
      ),
    );
  });
  const saveSlot = async (req: Request, res: Response) => {
    const r = req as unknown as AuthRequest;
    const s = slotSchema.parse(req.body);
    res.json({
      id: result(
        await r.db.rpc("manage_slot", {
          p_property: s.property_id,
          p_start: s.start_time,
          p_end: s.end_time,
          p_type: s.viewing_type,
          p_url: s.meeting_url || null,
          p_slot: req.params.id ? uuid.parse(req.params.id) : null,
        }),
      ),
    });
  };
  app.post("/api/slots", role("landlord"), saveSlot);
  app.patch("/api/slots/:id", role("landlord"), saveSlot);
  app.delete("/api/slots/:id", role("landlord"), async (req, res) => {
    result(
      await (req as unknown as AuthRequest).db.rpc("remove_slot", {
        p_slot: uuid.parse(req.params.id),
      }),
    );
    res.status(204).end();
  });
  app.get("/api/bookings", async (req, res) =>
    res.json(
      result(await (req as unknown as AuthRequest).db.rpc("my_appointments")),
    ),
  );
  app.post("/api/bookings", role("student"), async (req, res) => {
    const id = result(
      await (req as unknown as AuthRequest).db.rpc("book_viewing", {
        p_slot: uuid.parse(req.body.slot_id),
      }),
    ) as string;
    // The landlord's notice is already in the table: book_viewing wrote it in
    // the same transaction as the booking. Telling him is a copy of that row,
    // and it happens strictly after this response has gone. Note that nothing
    // here is awaited, and that deliverAfterResponse returns void so that it
    // cannot be. A landlord who is not looking at the site is the whole reason
    // this exists; a student watching a spinner for a booking that already
    // succeeded would be a poor way to pay for it.
    deliverAfterResponse({
      res,
      lookup: resolveRecipientForBooking(mailDb, id),
      sender,
      site,
    });
    res.status(201).json({ id });
  });
  app.patch("/api/bookings/:id/cancel", async (req, res) => {
    result(
      await (req as unknown as AuthRequest).db.rpc("cancel_booking", {
        p_booking: uuid.parse(req.params.id),
      }),
    );
    // The notice for the other participant is already in the table:
    // cancel_booking wrote it in the same transaction as the cancellation, and
    // worked out which side to address, so nothing here decides who is told.
    //
    // This route needs the send more than the booking route does, and that is
    // the reason it is here. A booking the landlord has not read costs him an
    // appointment he did not know about. A cancellation the other person has
    // not read costs them the journey: the body this sends says "Do not travel
    // to it", and a sentence that only appears once somebody opens the site is
    // not a sentence that stops a journey. Either participant may cancel, so
    // either participant may be the one travelling.
    //
    // The id is the one the RPC above already parsed. If it were not a uuid,
    // uuid.parse would have thrown before this line could be reached.
    deliverAfterResponse({
      res,
      lookup: resolveRecipientForBooking(mailDb, req.params.id),
      sender,
      site,
    });
    res.status(204).end();
  });
  app.patch(
    "/api/bookings/:id/complete",
    role("landlord"),
    async (req, res) => {
      result(
        await (req as unknown as AuthRequest).db.rpc("complete_booking", {
          p_booking: uuid.parse(req.params.id),
        }),
      );
      res.status(204).end();
    },
  );
  // Notices. A recipient reads their own and marks them read; nothing else is
  // possible from here, because the database grants INSERT and DELETE on the
  // table to nobody. Both of these go through the reader's own token, so the
  // row-level policy is what enforces ownership, not this code.
  app.get("/api/notifications", async (req, res) => {
    const r = req as unknown as AuthRequest;
    // The count is asked separately rather than derived from the list, so a
    // reader with more unread notices than one page still sees the true number.
    const unread = await r.db
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .is("read_at", null);
    result(unread);
    res.json({
      unread: unread.count ?? 0,
      items: result(
        await r.db
          .from("notifications")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(50),
      ),
    });
  });
  app.patch("/api/notifications/:id/read", async (req, res) => {
    const r = req as unknown as AuthRequest;
    result(
      await r.db
        .from("notifications")
        .update({ read_at: new Date().toISOString() })
        .eq("id", uuid.parse(req.params.id))
        .is("read_at", null),
    );
    res.status(204).end();
  });
  app.post("/api/notifications/read", async (req, res) => {
    const r = req as unknown as AuthRequest;
    result(
      await r.db
        .from("notifications")
        .update({ read_at: new Date().toISOString() })
        .is("read_at", null),
    );
    res.status(204).end();
  });
  // Your own record. Read through the reader's own token, so the row-level
  // policy on account_events is what enforces ownership and not this code. The
  // function is used rather than the table because the clock's own withdrawal
  // is not a stored row: see 011_account_log.sql.
  app.get("/api/account-events", async (req, res) => {
    const r = req as unknown as AuthRequest;
    res.json(result(await r.db.rpc("my_account_events")));
  });
  // The two people a booking puts together, talking about it. Both of these
  // go through the reader's own token and both call a function in 013, so the
  // row-level policies and the one retention gate in that file are what decide
  // who reads and who writes, not this code: a request that skips the API and
  // goes straight to PostgREST with a valid token gets the same answer, which
  // is what the attack transcript in ROUND-SPEAK.md shows.
  //
  // There is no filter here and there never will be one. The body is passed to
  // the database as the person typed it; nothing scans it for a phone number,
  // an address or a name, and the page says so above the box. A filter that
  // half works teaches a reader the product is watching, and then the message
  // it misses is the one that mattered.
  //
  // The GET sweeps closed threads as a side effect, inside booking_thread(),
  // because nothing in this product executes at the instant a retention window
  // closes. That is 013 part D and it is the honest version of the 30-day arm.
  app.get("/api/bookings/:id/messages", async (req, res) => {
    const r = req as unknown as AuthRequest;
    res.json(
      result(
        await r.db.rpc("booking_thread", {
          p_booking: uuid.parse(req.params.id),
        }),
      ),
    );
  });
  // Sending cannot be a bare insert, even though 013's policy allows one: the
  // notice that tells the other person a message exists is written by
  // add_notice(), whose EXECUTE is revoked from public. Nothing about the
  // notice can be forged from here or from a client, because the recipient,
  // the actor and the kind are all computed inside the function and the notice
  // body carries no part of the message.
  app.post("/api/bookings/:id/messages", async (req, res) => {
    const r = req as unknown as AuthRequest;
    const line = bookingMessageSchema.parse(req.body);
    res.status(201).json(
      result(
        await r.db.rpc("send_booking_message", {
          p_booking: uuid.parse(req.params.id),
          p_body: line.body,
        }),
      ),
    );
  });
  // The report channel. Both of these go through the reader's own token, so
  // the row-level policies on safety_reports are what enforce ownership and
  // not this code: a request that skips the API and goes straight to PostgREST
  // with a valid token gets the same answer.
  //
  // There is no notify step here and there never will be one. Nothing is
  // emailed, nothing is posted, nothing is written to the account log, and the
  // owner of the listing is not told. The page says all of that above the box.
  // If a later round adds a recipient, it has to add it here, and this comment
  // is where it has to argue with.
  app.get("/api/reports", async (req, res) => {
    const r = req as unknown as AuthRequest;
    res.json(
      result(
        await r.db
          .from("safety_reports")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(100),
      ),
    );
  });
  app.post("/api/reports", async (req, res) => {
    const r = req as unknown as AuthRequest;
    const note = reportSchema.parse(req.body);
    res.status(201).json(
      result(
        await r.db
          .from("safety_reports")
          .insert({
            // Never from the body. The WITH CHECK on the insert policy refuses
            // somebody else's id anyway, which is the point of having both.
            author_id: r.user.id,
            kind: note.kind,
            body: note.body,
            booking_id: note.booking_id ?? null,
            property_id: note.property_id ?? null,
          })
          .select("id,created_at")
          .single(),
      ),
    );
  });
  // Pseudonymisation, run by the person themselves. The function takes no
  // arguments and acts on the caller's own id, so there is nothing for this
  // route to pass and nothing for it to get wrong. It answers the row before
  // and after, which the profile page shows the person, because a procedure
  // that claims to have run should be able to show what it did.
  app.post("/api/profile/withdraw", async (req, res) => {
    const r = req as unknown as AuthRequest;
    // THE PHOTOGRAPHS GO FIRST, and until this round nothing in the product
    // ever removed one on a withdrawal. Measured in tests/storage-sweep.test.ts
    // part B: a landlord withdrew, every photograph row stayed where it was by
    // design, and every file stayed in a public bucket whose URLs do not
    // expire. The row vanished from every reader's view in the same instant,
    // so the listing was gone from the site and the photograph was still being
    // served to anyone holding its address.
    //
    // WHICH ONES. 020 part A answers with the files of the listings this person
    // has already taken off the site, and with nothing else. A withdrawal does
    // not retire a landlord's listings: 013 part D and /privacy both say so,
    // and emptying an active listing's photographs would leave a live
    // advertisement for a room nobody can see. The count of what stayed is in
    // the answer so the profile page can say it rather than imply the rest went.
    //
    // THE ORDER IS 018'S, and the file goes before the row for the reason
    // DELETE /api/images/:id gives at length: a row deleted first leaves a file
    // nothing in the product can address. Judged on DATA and not on error for
    // the same reason, with the same list() question after an empty answer,
    // because a real Supabase reports success for nothing done.
    //
    // A REFUSAL DOES NOT BLOCK THE WITHDRAWAL. The person asked for her name to
    // be taken back and that part needs no bucket. A file the storage kept is
    // counted as kept, its row stays so that the Remove button still reaches
    // it, and she is told the number rather than a comfortable total.
    const off = result(
      await r.db.rpc("my_photographs_off_the_site"),
    ) as Array<{ image_id: string; storage_path: string }> | null;
    let photographs_removed = 0;
    let photographs_kept = 0;
    for (const photo of off ?? []) {
      let gone = false;
      try {
        const removed = result(
          await r.db.storage
            .from("property-images")
            .remove([photo.storage_path]),
        );
        gone = Boolean(removed?.length);
        if (!gone) {
          const cut = photo.storage_path.lastIndexOf("/");
          const found = result(
            await r.db.storage
              .from("property-images")
              .list(photo.storage_path.slice(0, cut), {
                search: photo.storage_path.slice(cut + 1),
                limit: 1,
              }),
          );
          // An absent path answers the same empty list as one row-level
          // security hid, and an absent path is already the state this route
          // wants, so let it through and take the row with it.
          gone = !found?.length;
        }
      } catch {
        gone = false;
      }
      if (gone) {
        result(await r.db.from("property_images").delete().eq("id", photo.image_id));
        photographs_removed += 1;
      } else photographs_kept += 1;
    }
    res.json({
      ...result(await r.db.rpc("pseudonymise_my_account")),
      photographs_removed,
      photographs_kept,
    });
  });
  // THE SAVED LIST SHIPS ONE PHOTOGRAPH A CARD, for the reason the browse list
  // does and the landlord's own listings above do not: every page that reads a
  // photograph off this route reads exactly one.
  //
  // Three consumers. account-pages.tsx:1018 hands each row to PropertyCard,
  // which reads property_images[0].image_url and nothing else. lib.tsx:76 and
  // account-pages.tsx:289 read property_id alone and never look at the embed.
  // None of them has a surface that shows a second photograph of a room it is
  // only listing.
  //
  // Measured on 30 December 2026 against all twenty migrations in a clean
  // database, twenty saved rooms of 24 photographs each, fictional data:
  // `property_images(*)` answered 257,981 bytes, of which 229,980 (89.15 per
  // cent) were image rows the page could not draw. One ordered row of two
  // columns is 33,081 bytes, 87.18 per cent less, with every card still holding
  // its photograph.
  //
  // `created_at asc` is what makes it the same photograph on every request
  // rather than whichever row the database hands back, and it is the same
  // photograph the browse card shows, which is why a room looks the same in the
  // list it was saved from and in the list it was saved to.
  app.get("/api/saved", role("student"), async (req, res) => {
    const r = req as unknown as AuthRequest;
    res.json(
      result(
        await r.db
          .from("saved_properties")
          .select("property_id,properties(*,property_images(id,image_url))")
          .order("created_at", {
            referencedTable: "properties.property_images",
            ascending: true,
          })
          .limit(1, { referencedTable: "properties.property_images" })
          .eq("student_id", r.user.id),
      ),
    );
  });
  app.post("/api/saved/:id", role("student"), async (req, res) => {
    const r = req as unknown as AuthRequest;
    result(
      await r.db.from("saved_properties").insert({
        student_id: r.user.id,
        property_id: uuid.parse(req.params.id),
      }),
    );
    res.status(201).end();
  });
  app.delete("/api/saved/:id", role("student"), async (req, res) => {
    const r = req as unknown as AuthRequest;
    result(
      await r.db
        .from("saved_properties")
        .delete()
        .eq("student_id", r.user.id)
        .eq("property_id", uuid.parse(req.params.id)),
    );
    res.status(204).end();
  });
  app.use((_req, res) =>
    res.status(404).json({ error: "Endpoint not found." }),
  );
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof z.ZodError) {
      res.status(400).json({
        // A rule about the record as a whole has no field to point at, and
        // prefixing it with an empty path left the reader a leading colon.
        error: err.issues
          .map((i) =>
            i.path.length ? `${i.path.join(".")}: ${i.message}` : i.message,
          )
          .join("; "),
      });
      return;
    }
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    console.error(
      "Request failed",
      err instanceof Error ? err.name : "unknown",
    );
    res.status(500).json({ error: "Something went wrong. Please try again." });
  });
  return app;
}
