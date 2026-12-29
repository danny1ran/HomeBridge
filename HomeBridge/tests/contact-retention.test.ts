import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { sniffImageType, IMAGE_EXTENSIONS } from "../shared/image-sniff";

const ids = {
  landlord: "20000000-0000-4000-8000-000000000001",
  student: "20000000-0000-4000-8000-000000000002",
  other: "20000000-0000-4000-8000-000000000003",
};
const names: Record<keyof typeof ids, string> = {
  landlord: "Fictional Owner",
  student: "Mai Fictional Nguyen",
  other: "Second Fictional Student",
};
const MIGRATIONS = [
  "001_homebridge.sql",
  "002_integrity.sql",
  "003_coordinates.sql",
  "004_booking_snapshot.sql",
  "006_notifications.sql",
  "007_pin_required.sql",
];

/**
 * A database shaped like a Supabase project rather than like a bare
 * PostgreSQL. The difference that matters is the last block: Supabase sets
 * default privileges on the public schema that hand anon, authenticated and
 * service_role every privilege on anything postgres creates there. Read off a
 * running Supabase 17.12 database:
 *
 *   postgres | public | f | {postgres=X/postgres,anon=X/postgres,
 *                            authenticated=X/postgres,service_role=X/postgres}
 *
 * Without this, a test of the EXECUTE revokes passes while the real project
 * is wide open, which is exactly how the ineffective revokes in 001 survived
 * several rounds of review.
 */
async function freshDatabase(through = MIGRATIONS) {
  const db = new PGlite({ extensions: { btree_gist } });
  await db.exec(`create role anon; create role authenticated; create role service_role;
 create schema auth; create schema storage;
 create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb);
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 grant usage on schema public,auth to anon,authenticated,service_role;
 grant execute on function auth.uid() to anon,authenticated,service_role;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(id uuid,name text,bucket_id text); alter table storage.objects enable row level security;
 create function storage.foldername(text) returns text[] language sql as $$select string_to_array($1,'/')$$;
 alter default privileges in schema public grant all on tables to postgres, anon, authenticated, service_role;
 alter default privileges in schema public grant all on functions to postgres, anon, authenticated, service_role;
 alter default privileges in schema public grant all on sequences to postgres, anon, authenticated, service_role;`);
  for (const file of through) await apply(db, file);
  for (const [key, id] of Object.entries(ids))
    await db.query(`insert into auth.users values($1,$2,$3)`, [
      id,
      `${key}@example.invalid`,
      JSON.stringify({
        full_name: names[key as keyof typeof ids],
        role: key === "landlord" ? "landlord" : "student",
      }),
    ]);
  return db;
}

const apply = async (db: PGlite, file: string) =>
  db.exec(
    await readFile(
      new URL(`../supabase/migrations/${file}`, import.meta.url),
      "utf8",
    ),
  );

const as = async (db: PGlite, id: string, role = "authenticated") => {
  await db.exec(`reset role; set role ${role};`);
  await db.query(`select set_config('request.jwt.claim.sub',$1,false)`, [id]);
};
const asOwner = (db: PGlite) => db.exec(`reset role;`);
const scalar = async (db: PGlite, sql: string, params: unknown[] = []) =>
  Object.values(
    (await db.query<Record<string, unknown>>(sql, params)).rows[0],
  )[0];

const canExecute = async (db: PGlite, role: string, signature: string) => {
  await asOwner(db);
  return (await scalar(db, `select has_function_privilege($1,$2,'EXECUTE')`, [
    role,
    signature,
  ])) as boolean;
};

/** A listing with a pin, because 006 refuses an active one without. */
async function seedProperty(db: PGlite) {
  await as(db, ids.landlord);
  return (await scalar(
    db,
    `insert into public.properties(landlord_id,title,description,city,address,monthly_rent,room_type,bedrooms,bathrooms,available_from,latitude,longitude)
     values($1,'Room above the fictional bakery','A sufficiently detailed fictional listing description for the checks','Hamilton','1 Fictional Juniper Street',900,'Private room',1,1,current_date,43.2609,-79.9192) returning id`,
    [ids.landlord],
  )) as string;
}
async function seedSlot(db: PGlite, property: string, days = 3) {
  await as(db, ids.landlord);
  return (await scalar(
    db,
    `select public.manage_slot($1,now()+($2||' days')::interval,now()+($2||' days')::interval+interval '30 minutes','in-person',null)`,
    [property, days],
  )) as string;
}
const appointments = async (db: PGlite, viewer: string) => {
  await as(db, viewer);
  return (await scalar(db, `select public.my_appointments()`)) as Record<
    string,
    unknown
  >[];
};
const inbox = async (db: PGlite, recipient: string) => {
  await asOwner(db);
  return (
    await db.query<{ kind: string; body: string }>(
      `select kind, body from public.notifications where recipient_id=$1 order by created_at`,
      [recipient],
    )
  ).rows;
};

// These are the signatures 001 and 005 try to revoke from PUBLIC.
const REACHABLE_SIGNED_OUT = [
  "public.available_slots(uuid)",
  "public.owns_property(uuid)",
  "public.has_booking(uuid)",
];
const SIGNED_IN_ONLY = [
  "public.my_role()",
  "public.book_viewing(uuid)",
  "public.cancel_booking(uuid)",
  "public.complete_booking(uuid)",
  "public.manage_slot(uuid,timestamptz,timestamptz,text,text,uuid)",
  "public.remove_slot(uuid)",
  "public.my_appointments()",
];
const NOBODY = [
  "public.create_profile()",
  "public.add_notice(uuid,uuid,uuid,uuid,text,text,text)",
  "public.notify_listing_retired()",
];

test("EXECUTE on the application's functions", async (t) => {
  const db = await freshDatabase();

  await t.test(
    "before 007, anon can execute every one of them, revoke lines and all",
    async () => {
      for (const signature of [...SIGNED_IN_ONLY, ...NOBODY])
        assert.equal(
          await canExecute(db, "anon", signature),
          true,
          `anon should still hold EXECUTE on ${signature} before 007`,
        );
    },
  );

  await t.test(
    "007 takes it back without breaking the signed-out site",
    async () => {
      await asOwner(db);
      await apply(db, "008_contact_retention.sql");
      for (const signature of SIGNED_IN_ONLY) {
        assert.equal(
          await canExecute(db, "anon", signature),
          false,
          `anon must not hold EXECUTE on ${signature}`,
        );
        assert.equal(
          await canExecute(db, "authenticated", signature),
          true,
          `authenticated must keep EXECUTE on ${signature}`,
        );
      }
      for (const signature of NOBODY)
        for (const role of ["anon", "authenticated"])
          assert.equal(
            await canExecute(db, role, signature),
            false,
            `${role} must not hold EXECUTE on ${signature}`,
          );
      for (const signature of REACHABLE_SIGNED_OUT)
        assert.equal(
          await canExecute(db, "anon", signature),
          true,
          `a signed-out visitor still needs ${signature}`,
        );
    },
  );

  await t.test("anon is refused at the door, not just on paper", async () => {
    await as(db, "", "anon");
    await assert.rejects(
      db.query(`select public.my_role()`),
      /permission denied/,
    );
    await assert.rejects(
      db.query(`select public.my_appointments()`),
      /permission denied/,
    );
  });

  await t.test(
    "007 makes 001's own revoke idiom work for the next function added",
    async () => {
      await asOwner(db);
      // PostgreSQL's built-in default still grants EXECUTE to PUBLIC, and anon
      // is part of PUBLIC, so a new function is still reachable until its own
      // revoke line is written. That is the limit, asserted rather than
      // glossed.
      await db.exec(
        `create function public.a_later_addition() returns integer language sql as $$ select 1 $$;`,
      );
      assert.equal(
        await canExecute(db, "anon", "public.a_later_addition()"),
        true,
      );
      // What 007 changes is that the one line 001 already writes now has the
      // effect its author intended. Before 007 this same statement left the
      // direct anon grant in place.
      await db.exec(
        `revoke execute on function public.a_later_addition() from public;`,
      );
      assert.equal(
        await canExecute(db, "anon", "public.a_later_addition()"),
        false,
      );
    },
  );

  await t.test(
    "and before 007 that same line would not have been enough",
    async () => {
      const bare = await freshDatabase(MIGRATIONS);
      await bare.exec(
        `create function public.a_later_addition() returns integer language sql as $$ select 1 $$;
         revoke execute on function public.a_later_addition() from public;`,
      );
      assert.equal(
        await canExecute(bare, "anon", "public.a_later_addition()"),
        true,
        "the direct grant from Supabase's default privileges survives a revoke from PUBLIC",
      );
      await bare.close();
    },
  );
  await db.close();
});

test("a cancelled viewing withdraws the student's contact details", async (t) => {
  const db = await freshDatabase();
  await apply(db, "008_contact_retention.sql");
  const property = await seedProperty(db);
  const slot = await seedSlot(db, property);
  await as(db, ids.student);
  const booking = (await scalar(db, `select public.book_viewing($1)`, [
    slot,
  ])) as string;

  await t.test(
    "while the viewing stands, the landlord sees who is coming",
    async () => {
      const [row] = await appointments(db, ids.landlord);
      assert.equal(row.student_name, names.student);
      assert.equal(row.student_email, "student@example.invalid");
      assert.equal(row.student_contact_withdrawn, false);
    },
  );

  await t.test(
    "the student cancels, and the landlord's copy goes",
    async () => {
      await as(db, ids.student);
      await db.query(`select public.cancel_booking($1)`, [booking]);
      const [row] = await appointments(db, ids.landlord);
      assert.equal(row.status, "cancelled");
      assert.equal(row.student_name, null);
      assert.equal(row.student_email, null);
      assert.equal(row.student_contact_withdrawn, true);
      // The masking already in place before this round, still in place.
      assert.equal(row.meeting_url, null);
    },
  );

  await t.test("the student keeps her own record of it", async () => {
    const [row] = await appointments(db, ids.student);
    assert.equal(row.student_name, names.student);
    assert.equal(row.student_email, "student@example.invalid");
  });

  await t.test(
    "it does not matter which of the two called the viewing off",
    async () => {
      const second = await seedSlot(db, property, 5);
      await as(db, ids.student);
      const b2 = (await scalar(db, `select public.book_viewing($1)`, [
        second,
      ])) as string;
      await as(db, ids.landlord);
      await db.query(`select public.cancel_booking($1)`, [b2]);
      const row = (await appointments(db, ids.landlord)).find(
        (r) => r.id === b2,
      )!;
      assert.equal(row.student_name, null);
      assert.equal(row.student_email, null);
    },
  );

  await t.test(
    "a viewing that happened keeps its contact details, which is this migration's stated limit",
    async () => {
      await asOwner(db);
      const third = (await scalar(
        db,
        `insert into public.viewing_slots(property_id,landlord_id,start_time,end_time,viewing_type)
         values($1,$2,now()-interval '2 hours',now()-interval '90 minutes','in-person') returning id`,
        [property, ids.landlord],
      )) as string;
      const b3 = (await scalar(
        db,
        `insert into public.bookings(property_id,student_id,slot_id,property_title,property_address)
         values($1,$2,$3,'Room above the fictional bakery','1 Fictional Juniper Street') returning id`,
        [property, ids.student, third],
      )) as string;
      await as(db, ids.landlord);
      await db.query(`select public.complete_booking($1)`, [b3]);
      const row = (await appointments(db, ids.landlord)).find(
        (r) => r.id === b3,
      )!;
      assert.equal(row.status, "completed");
      assert.equal(row.student_name, names.student);
      assert.equal(row.student_contact_withdrawn, false);
    },
  );
  await db.close();
});

test("no second copy of the name in the landlord's inbox", async (t) => {
  await t.test(
    "005 writes the student's name into the notice, and it outlives the cancellation",
    async () => {
      const db = await freshDatabase();
      const property = await seedProperty(db);
      const slot = await seedSlot(db, property);
      await as(db, ids.student);
      const booking = (await scalar(db, `select public.book_viewing($1)`, [
        slot,
      ])) as string;
      await db.query(`select public.cancel_booking($1)`, [booking]);
      const bodies = (await inbox(db, ids.landlord)).map((r) => r.body);
      assert.ok(
        bodies.some((b) => b.includes(names.student)),
        "this is the defect: the name is in the landlord's inbox after the cancellation",
      );

      // 007 rewrites the two shapes that carry it.
      await asOwner(db);
      await apply(db, "008_contact_retention.sql");
      for (const row of await inbox(db, ids.landlord))
        assert.ok(
          !row.body.includes(names.student),
          `${row.kind} still names the student: ${row.body}`,
        );
      await db.close();
    },
  );

  await t.test("new notices never carry it in the first place", async () => {
    const db = await freshDatabase();
    await apply(db, "008_contact_retention.sql");
    const property = await seedProperty(db);
    const slot = await seedSlot(db, property);
    await as(db, ids.student);
    const booking = (await scalar(db, `select public.book_viewing($1)`, [
      slot,
    ])) as string;
    let bodies = await inbox(db, ids.landlord);
    assert.equal(bodies.length, 1);
    assert.equal(bodies[0].kind, "booking_confirmed");
    assert.ok(!bodies[0].body.includes(names.student));
    assert.ok(bodies[0].body.startsWith("A student booked a viewing of"));

    await as(db, ids.student);
    await db.query(`select public.cancel_booking($1)`, [booking]);
    bodies = await inbox(db, ids.landlord);
    assert.equal(bodies.length, 2);
    for (const row of bodies) assert.ok(!row.body.includes(names.student));
    assert.ok(bodies[1].body.startsWith("The student cancelled the viewing"));
    await db.close();
  });

  await t.test(
    "when the owner cancels, the student is still told who did it",
    async () => {
      const db = await freshDatabase();
      await apply(db, "008_contact_retention.sql");
      const property = await seedProperty(db);
      const slot = await seedSlot(db, property);
      await as(db, ids.student);
      const booking = (await scalar(db, `select public.book_viewing($1)`, [
        slot,
      ])) as string;
      await as(db, ids.landlord);
      await db.query(`select public.cancel_booking($1)`, [booking]);
      const bodies = await inbox(db, ids.student);
      assert.equal(bodies.length, 1);
      assert.ok(
        bodies[0].body.includes(names.landlord),
        "a student has no other way to learn the owner's name",
      );
      await db.close();
    },
  );
});

test("an image is what its first bytes say, not what its name says", () => {
  const png = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13,
  ]);
  const jpeg = new Uint8Array([
    0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1,
  ]);
  const webp = new Uint8Array([
    0x52, 0x49, 0x46, 0x46, 36, 0, 0, 0, 0x57, 0x45, 0x42, 0x50,
  ]);
  assert.equal(sniffImageType(png), "image/png");
  assert.equal(sniffImageType(jpeg), "image/jpeg");
  assert.equal(sniffImageType(webp), "image/webp");
  assert.equal(IMAGE_EXTENSIONS[sniffImageType(png)!], "png");
  assert.equal(IMAGE_EXTENSIONS[sniffImageType(webp)!], "webp");

  // The upload the bucket used to accept: a text file called hello.png, which
  // a browser reports as image/png because of its extension alone.
  const text = new TextEncoder().encode("this is not an image at all");
  assert.equal(sniffImageType(text), null);
  // An SVG is an image and is not in the bucket's list, because it carries
  // script and the bucket is served to the public.
  assert.equal(
    sniffImageType(new TextEncoder().encode('<svg xmlns="http://www.w3')),
    null,
  );
  // A RIFF container that is not WebP, and a truncated signature.
  assert.equal(
    sniffImageType(
      new Uint8Array([
        0x52, 0x49, 0x46, 0x46, 4, 0, 0, 0, 0x41, 0x56, 0x49, 0x20,
      ]),
    ),
    null,
  );
  assert.equal(sniffImageType(new Uint8Array([0x89, 0x50, 0x4e])), null);
  assert.equal(sniffImageType(new Uint8Array()), null);
});
