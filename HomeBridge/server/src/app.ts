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
  filtersSchema,
  propertyPatchSchema,
  propertySchema,
  profileSchema,
  slotSchema,
  uuid,
} from "../../shared/validation.js";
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
// Said when the database has no latitude and longitude columns, so it is
// older than supabase/migrations/003_coordinates.sql.
const MISSING_COORDINATES =
  "RabbitNest cannot save listings yet: its database is missing the map pin columns. Whoever runs this site needs to apply supabase/migrations/003_coordinates.sql. This is a problem at our end, not with anything you entered.";
function result<T>(r: {
  data: T;
  error: { code?: string; message: string } | null;
}): T {
  if (r.error) {
    const e = r.error;
    // PostgREST always names what it objected to, either an SQLSTATE or one of
    // its own PGRST codes. An error with no code at all did not come from the
    // database: the connection failed, or a proxy answered in its place. That
    // is not a bad request, and the reader must not be told to check entries
    // they cannot fix.
    if (!e.code) throw new HttpError(503, UNREACHABLE);
    // PostgREST answers PGRST204 when the request names a column the database
    // does not have. For the map pin that means 003_coordinates.sql was never
    // applied, and until it is, no listing can be saved at all, because every
    // insert carries the pin. Say which file is missing: the reader cannot fix
    // their entries, and whoever runs the site needs the one fact that helps.
    if (e.code === "PGRST204" && /latitude|longitude/.test(e.message))
      throw new HttpError(503, MISSING_COORDINATES);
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
            ? e.message
            : "Unable to save or load this request. Check your entries and try again.",
    );
  }
  return r.data;
}
export function createApp(config: {
  url: string;
  key: string;
  origins: string[];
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
  app.get("/api/properties", async (req, res) => {
    const f = filtersSchema.parse(req.query);
    let q = client()
      .from("properties")
      .select("*,property_images(*)")
      .eq("status", "active");
    if (f.city) q = q.ilike("city", `%${f.city.replace(/[%_]/g, "")}%`);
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
        .select("*,property_images(*)")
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
  app.get("/api/listings", role("landlord"), async (req, res) => {
    const r = req as unknown as AuthRequest;
    res.json(
      result(
        await r.db
          .from("properties")
          .select("*,property_images(*)")
          .eq("landlord_id", r.user.id)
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
      storage_path.includes("..")
    )
      throw new HttpError(403, "Invalid image path.");
    const { data } = r.db.storage
      .from("property-images")
      .getPublicUrl(storage_path);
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
    // Delete the row before the file. Neither step can join the other in a
    // transaction, so one of them has to fail first. A file left behind in the
    // bucket costs some storage and nothing else, while a row whose file is
    // already gone renders on the listing as a broken image.
    result(await r.db.from("property_images").delete().eq("id", img.id));
    if (img.storage_path)
      result(
        await r.db.storage.from("property-images").remove([img.storage_path]),
      );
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
  app.post("/api/bookings", role("student"), async (req, res) =>
    res
      .status(201)
      .json({
        id: result(
          await (req as unknown as AuthRequest).db.rpc("book_viewing", {
            p_slot: uuid.parse(req.body.slot_id),
          }),
        ),
      }),
  );
  app.patch("/api/bookings/:id/cancel", async (req, res) => {
    result(
      await (req as unknown as AuthRequest).db.rpc("cancel_booking", {
        p_booking: uuid.parse(req.params.id),
      }),
    );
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
  app.get("/api/saved", role("student"), async (req, res) => {
    const r = req as unknown as AuthRequest;
    res.json(
      result(
        await r.db
          .from("saved_properties")
          .select("property_id,properties(*,property_images(*))")
          .eq("student_id", r.user.id),
      ),
    );
  });
  app.post("/api/saved/:id", role("student"), async (req, res) => {
    const r = req as unknown as AuthRequest;
    result(
      await r.db
        .from("saved_properties")
        .insert({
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
      res
        .status(400)
        .json({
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
