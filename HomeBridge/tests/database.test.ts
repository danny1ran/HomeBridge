import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
const ids = {
  landlord: "10000000-0000-4000-8000-000000000001",
  other: "10000000-0000-4000-8000-000000000002",
  student: "10000000-0000-4000-8000-000000000003",
  stranger: "10000000-0000-4000-8000-000000000004",
};
test("PostgreSQL schema, authorization, and reservation lifecycle", async (t) => {
  const db = new PGlite({ extensions: { btree_gist } });
  await db.exec(`create role service_role bypassrls; create role anon; create role authenticated; create schema auth; create schema storage;
 create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb);
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 grant usage on schema public,auth to anon,authenticated; grant execute on function auth.uid() to anon,authenticated;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(id uuid,name text,bucket_id text); alter table storage.objects enable row level security;
 create function storage.foldername(text) returns text[] language sql as $$select string_to_array($1,'/')$$;`);
  for (const file of [
    "001_homebridge.sql",
    "002_integrity.sql",
    "003_coordinates.sql",
    "004_booking_snapshot.sql",
    "005_owner_ads.sql",
    "006_notifications.sql",
  ])
    await db.exec(
      await readFile(
        new URL(`../supabase/migrations/${file}`, import.meta.url),
        "utf8",
      ),
    );
  await db.exec("grant select,update on public.properties to service_role");
  for (const [name, id] of Object.entries(ids))
    await db.query(`insert into auth.users values($1,$2,$3)`, [
      id,
      `${name}@example.invalid`,
      JSON.stringify({
        full_name: name,
        role: name === "landlord" || name === "other" ? "landlord" : "student",
      }),
    ]);
  const as = async (id: string, role = "authenticated") => {
    await db.exec(`reset role; set role ${role};`);
    await db.query(`select set_config('request.jwt.claim.sub',$1,false)`, [id]);
  };
  const scalar = async (sql: string, params: unknown[] = []) =>
    Object.values(
      (await db.query<Record<string, unknown>>(sql, params)).rows[0],
    )[0] as string;
  await as(ids.landlord);
  const property = await scalar(
    `insert into public.properties(landlord_id,title,description,city,address,monthly_rent,room_type,bedrooms,bathrooms,available_from) values($1,'Fictional rental','A sufficiently detailed fictional listing description','Peterborough','Fictional sample address',850,'Private room',1,1,current_date) returning id`,
    [ids.landlord],
  );
  await t.test("only trusted prices on active owner links appear; unlinking hides history",async()=>{
    const url="https://www.facebook.com/marketplace/item/123/";
    await db.query("update properties set marketplace_url=$1 where id=$2",[url,property]);
    await as(ids.other);
    assert.equal((await db.query("update properties set marketplace_url=null where id=$1 returning id",[property])).rows.length,0);
    const add=(link:string)=>db.query("insert into ad_prices values($1,$2,925,now()) returning rent",[property,link]);
    await assert.rejects(add(url),/permission denied/);
    await as("","service_role");
    assert.equal((await add(url+"4")).rows.length,0);
    assert.equal((await add(url)).rows.length,1);
    await as("","anon");
    assert.equal(await scalar("select rent from ad_prices"),925);
    await as(ids.landlord);
    await db.query("update properties set marketplace_url=null where id=$1",[property]);
    assert.equal((await db.query("select * from ad_prices")).rows.length,0);
  });
  const createSlot = async (days = 2) =>
    scalar(
      `select public.manage_slot($1,now()+($2||' days')::interval,now()+($2||' days')::interval+interval '30 minutes','virtual','https://example.com/private-meeting')`,
      [property, days],
    );
  const slot = await createSlot();
  let booking = "";
  await t.test(
    "anonymous visitors see properties and safe availability, never meeting URLs",
    async () => {
      await as("", "anon");
      assert.equal((await db.query("select * from properties")).rows.length, 1);
      const rows = (
        await db.query<Record<string, unknown>>(
          "select * from available_slots($1)",
          [property],
        )
      ).rows;
      assert.equal(rows.length, 1);
      assert.ok(!("meeting_url" in rows[0]));
      await assert.rejects(
        db.query("select * from viewing_slots"),
        /permission denied/,
      );
      await assert.rejects(
        db.query("select book_viewing($1)", [slot]),
        /permission denied/,
      );
    },
  );
  await t.test(
    "students cannot become landlords or write another user profile",
    async () => {
      await as(ids.student);
      await assert.rejects(
        db.query("update profiles set role='landlord' where id=$1", [
          ids.student,
        ]),
        /permission denied/,
      );
      const r = await db.query(
        "update profiles set full_name='Hacked' where id=$1 returning id",
        [ids.landlord],
      );
      assert.equal(r.rows.length, 0);
      await assert.rejects(
        db.query(
          "select manage_slot($1,now()+interval '3 days',now()+interval '3 days 1 hour','virtual',null)",
          [property],
        ),
        /Not permitted/,
      );
    },
  );
  await t.test(
    "other landlord cannot modify this property or its availability",
    async () => {
      await as(ids.other);
      assert.equal(
        (
          await db.query(
            "update properties set title='Hacked title' where id=$1 returning id",
            [property],
          )
        ).rows.length,
        0,
      );
      await assert.rejects(
        db.query("select remove_slot($1)", [slot]),
        /Not permitted/,
      );
      await assert.rejects(
        db.query("select book_viewing($1)", [slot]),
        /Student account required/,
      );
    },
  );
  await t.test(
    "student books atomically and a competing booking is rejected",
    async () => {
      await as(ids.student);
      const attempts = await Promise.allSettled([
        db.query("select book_viewing($1) as id", [slot]),
        db.query("select book_viewing($1) as id", [slot]),
      ]);
      assert.equal(attempts.filter((x) => x.status === "fulfilled").length, 1);
      const won = attempts.find(
        (x) => x.status === "fulfilled",
      ) as PromiseFulfilledResult<{ rows: { id: string }[] }>;
      booking = won.value.rows[0].id;
      assert.equal(
        (await db.query("select * from available_slots($1)", [property])).rows
          .length,
        0,
      );
    },
  );
  await t.test(
    "participants see same booking, strangers cannot access private data",
    async () => {
      await as(ids.student);
      let rows = (
        await db.query<{
          my_appointments: { id: string; meeting_url: string }[];
        }>("select my_appointments()")
      ).rows[0].my_appointments;
      assert.equal(rows[0].id, booking);
      assert.equal(rows[0].meeting_url, "https://example.com/private-meeting");
      await as(ids.landlord);
      assert.equal(
        (
          await db.query<{ my_appointments: { id: string }[] }>(
            "select my_appointments()",
          )
        ).rows[0].my_appointments[0].id,
        booking,
      );
      await as(ids.stranger);
      assert.equal((await db.query("select * from bookings")).rows.length, 0);
      assert.equal(
        (await db.query("select * from viewing_slots")).rows.length,
        0,
      );
      await assert.rejects(
        db.query("select cancel_booking($1)", [booking]),
        /Not permitted/,
      );
    },
  );
  await t.test("reserved slot cannot be edited or removed", async () => {
    await as(ids.landlord);
    await assert.rejects(
      db.query("select remove_slot($1)", [slot]),
      /Cancel the upcoming/,
    );
    await assert.rejects(
      db.query(
        "select manage_slot($1,now()+interval '3 days',now()+interval '3 days 1 hour','virtual',null,$2)",
        [property, slot],
      ),
      /Cannot edit/,
    );
  });
  await t.test(
    "cancellation reopens the slot; cancelled student loses meeting access",
    async () => {
      await as(ids.student);
      await db.query("select cancel_booking($1)", [booking]);
      assert.equal(
        (await db.query("select * from available_slots($1)", [property])).rows
          .length,
        1,
      );
      const history = (
        await db.query<{ my_appointments: { meeting_url: null }[] }>(
          "select my_appointments()",
        )
      ).rows[0].my_appointments;
      assert.equal(history[0].meeting_url, null);
      await as(ids.stranger);
      const newId = await scalar("select book_viewing($1)", [slot]);
      assert.notEqual(newId, booking);
      await db.query("select cancel_booking($1)", [newId]);
    },
  );
  await t.test(
    "unavailable properties reject new bookings; removed slots stay removed",
    async () => {
      await as(ids.landlord);
      await db.query("update properties set status='unavailable' where id=$1", [
        property,
      ]);
      await as(ids.student);
      await assert.rejects(
        db.query("select book_viewing($1)", [slot]),
        /unavailable/,
      );
      await as(ids.landlord);
      await db.query("update properties set status='active' where id=$1", [
        property,
      ]);
      await db.query("select remove_slot($1)", [slot]);
      await as(ids.student);
      await assert.rejects(
        db.query("select book_viewing($1)", [slot]),
        /unavailable/,
      );
    },
  );
  await t.test(
    "saved properties are private and ownership cannot be spoofed",
    async () => {
      await as(ids.student);
      await db.query(
        "insert into saved_properties(student_id,property_id) values($1,$2)",
        [ids.student, property],
      );
      await assert.rejects(
        db.query(
          "insert into saved_properties(student_id,property_id) values($1,$2)",
          [ids.stranger, property],
        ),
        /row-level security/,
      );
      await as(ids.stranger);
      assert.equal(
        (await db.query("select * from saved_properties")).rows.length,
        0,
      );
    },
  );
  await t.test(
    "completed appointments are immutable and remain in history",
    async () => {
      await as(ids.landlord);
      const s = await createSlot(5);
      await as(ids.student);
      const b = await scalar("select book_viewing($1)", [s]);
      await db.exec("reset role");
      await db.query(
        "update viewing_slots set start_time=now()-interval '2 hours',end_time=now()-interval '1 hour' where id=$1",
        [s],
      );
      await as(ids.student);
      await assert.rejects(
        db.query("select complete_booking($1)", [b]),
        /Only the landlord/,
      );
      await as(ids.landlord);
      await db.query("select complete_booking($1)", [b]);
      await assert.rejects(
        db.query("select remove_slot($1)", [s]),
        /completed appointments/,
      );
      await as(ids.student);
      await assert.rejects(
        db.query("select cancel_booking($1)", [b]),
        /Only upcoming/,
      );
      assert.equal(
        await scalar("select status from bookings where id=$1", [b]),
        "completed",
      );
    },
  );
  await t.test("overlapping viewing slots are rejected", async () => {
    await as(ids.landlord);
    // Fixed literal timestamps. now() differs by microseconds between
    // statements, which hides range behaviour behind near-misses.
    const start = "2027-03-01 13:00:00+00";
    const end = "2027-03-01 15:00:00+00";
    const first = await scalar(
      `select public.manage_slot($1,$2::timestamptz,$3::timestamptz,'in-person')`,
      [property, start, end],
    );
    assert.ok(first);
    await assert.rejects(
      db.query(
        `select public.manage_slot($1,'2027-03-01 13:30:00+00'::timestamptz,'2027-03-01 14:30:00+00'::timestamptz,'in-person')`,
        [property],
      ),
      /exclusion constraint/,
    );
    // A different viewing type at the same instant stays allowed.
    assert.ok(
      await scalar(
        `select public.manage_slot($1,$2::timestamptz,$3::timestamptz,'virtual','https://example.com/private-meeting')`,
        [property, start, end],
      ),
    );
    // A removed slot no longer reserves its time for good.
    await db.query("select public.remove_slot($1)", [first]);
    assert.ok(
      await scalar(
        `select public.manage_slot($1,$2::timestamptz,$3::timestamptz,'in-person')`,
        [property, start, end],
      ),
    );
  });
  await t.test("a cancellation records who made it", async () => {
    const s = await createSlot(9);
    await as(ids.student);
    const b = await scalar("select book_viewing($1)", [s]);
    await as(ids.landlord);
    await db.query("select cancel_booking($1)", [b]);
    assert.equal(
      await scalar("select cancelled_by from bookings where id=$1", [b]),
      ids.landlord,
    );
    assert.ok(
      await scalar("select cancelled_at is not null from bookings where id=$1", [
        b,
      ]),
    );
    await as(ids.student);
    const mine = (await db.query<{ my_appointments: Record<string, unknown>[] }>(
      "select my_appointments()",
    )).rows[0].my_appointments;
    const row = mine.find((a) => a.id === b);
    assert.equal(row?.cancelled_by, ids.landlord);
  });
  await t.test(
    "a landlord archives a listing instead of deleting it",
    async () => {
      await as(ids.landlord);
      await assert.rejects(
        db.query("delete from properties where id=$1", [property]),
        /permission denied/,
      );
      await db.query("update properties set status='archived' where id=$1", [
        property,
      ]);
      // Hidden from the public, kept for the student who booked it.
      await as("", "anon");
      assert.equal((await db.query("select * from properties")).rows.length, 0);
      await as(ids.student);
      assert.equal((await db.query("select * from properties")).rows.length, 1);
      await as(ids.landlord);
      await db.query("update properties set status='active' where id=$1", [
        property,
      ]);
    },
  );
  await t.test("a listing pin is optional but must be a whole pair", async () => {
    await as(ids.landlord);
    // No pin is the starting state and stays valid.
    assert.equal(
      await scalar("select latitude is null from properties where id=$1", [
        property,
      ]),
      true,
    );
    await assert.rejects(
      db.query("update properties set latitude=43.26 where id=$1", [property]),
      /properties_location_pair/,
    );
    await assert.rejects(
      db.query(
        "update properties set latitude=120,longitude=-79.87 where id=$1",
        [property],
      ),
      /properties_latitude_range/,
    );
    await assert.rejects(
      db.query(
        "update properties set latitude=43.26,longitude=-400 where id=$1",
        [property],
      ),
      /properties_longitude_range/,
    );
    await db.query(
      "update properties set latitude=43.26,longitude=-79.87 where id=$1",
      [property],
    );
    assert.equal(
      await scalar("select longitude from properties where id=$1", [property]),
      -79.87,
    );
    // Clearing a pin takes both columns with it.
    await assert.rejects(
      db.query("update properties set longitude=null where id=$1", [property]),
      /properties_location_pair/,
    );
    await db.query(
      "update properties set latitude=null,longitude=null where id=$1",
      [property],
    );
  });
  await t.test(
    "an edit to a booked listing cannot rewrite the appointment",
    async () => {
      await as(ids.landlord);
      const booked = await scalar(
        `insert into public.properties(landlord_id,title,description,city,address,monthly_rent,room_type,bedrooms,bathrooms,available_from) values($1,'Quiet room by the escarpment trail','A sufficiently detailed fictional listing description','Hamilton','77 Fictional Juniper Street',900,'Private room',1,1,current_date) returning id`,
        [ids.landlord],
      );
      const when = await scalar(
        `select public.manage_slot($1,now()+interval '9 days',now()+interval '9 days'+interval '30 minutes','in-person',null)`,
        [booked],
      );
      await as(ids.student);
      const appointment = await scalar(`select public.book_viewing($1)`, [
        when,
      ]);
      // The landlord corrects, or replaces, what the listing says.
      await as(ids.landlord);
      await db.query(
        `update public.properties set title='Basement bunk, no window', address='412 Other Fictional Road' where id=$1`,
        [booked],
      );
      const mine = async () =>
        (
          (
            await db.query<{
              my_appointments: { id: string; [k: string]: unknown }[];
            }>(`select public.my_appointments()`)
          ).rows[0].my_appointments
        ).find((a) => a.id === appointment)!;
      await as(ids.student);
      const seen = await mine();
      // What she agreed to stands, and she is also told it has since changed,
      // rather than being shown a different home as though it were always this.
      assert.equal(seen.title, "Quiet room by the escarpment trail");
      assert.equal(seen.address, "77 Fictional Juniper Street");
      assert.equal(seen.current_title, "Basement bunk, no window");
      assert.equal(seen.current_address, "412 Other Fictional Road");
      // And it survives into her permanent record once the viewing is off.
      await db.query(`select public.cancel_booking($1)`, [appointment]);
      const afterwards = await mine();
      assert.equal(afterwards.status, "cancelled");
      assert.equal(afterwards.title, "Quiet room by the escarpment trail");
      assert.equal(afterwards.address, "77 Fictional Juniper Street");
    },
  );
  // Notices. The product's whole purpose is a meeting between two strangers,
  // and until 005 neither was told when the meeting changed.
  type Notice = {
    id: string;
    recipient_id: string;
    kind: string;
    title: string;
    body: string;
    booking_id: string | null;
    actor_id: string | null;
    read_at: string | null;
  };
  const notices = async (kind?: string) =>
    (
      await db.query<Notice>(
        kind
          ? "select * from public.notifications where kind=$1 order by created_at"
          : "select * from public.notifications order by created_at",
        kind ? [kind] : [],
      )
    ).rows;
  await t.test(
    "a cancellation is no longer silent: the other party is told",
    async () => {
      await as(ids.landlord);
      const home = await scalar(
        `insert into public.properties(landlord_id,title,description,city,address,monthly_rent,room_type,bedrooms,bathrooms,available_from) values($1,'Room above the fictional bakery','A sufficiently detailed fictional listing description','Hamilton','9 Fictional Larkspur Lane',880,'Private room',1,1,current_date) returning id`,
        [ids.landlord],
      );
      const when = await scalar(
        `select public.manage_slot($1,now()+interval '11 days',now()+interval '11 days'+interval '30 minutes','in-person',null)`,
        [home],
      );
      // The landlord learns a stranger is coming.
      await as(ids.student);
      const appointment = await scalar(`select public.book_viewing($1)`, [when]);
      await as(ids.landlord);
      const booked = (await notices("booking_confirmed")).filter(
        (n) => n.booking_id === appointment,
      );
      assert.equal(booked.length, 1);
      assert.equal(booked[0].recipient_id, ids.landlord);
      assert.match(booked[0].body, /booked a viewing of .+\(in-person\)/);
      // The landlord calls it off. Before 005 this wrote one row and told the
      // student nothing, so she could travel to 9 Fictional Larkspur Lane.
      await db.query(`select public.cancel_booking($1)`, [appointment]);
      await as(ids.student);
      const told = (
        await db.query<Notice>(
          "select * from public.notifications where booking_id=$1 and kind='booking_cancelled'",
          [appointment],
        )
      ).rows;
      assert.equal(told.length, 1);
      assert.equal(told[0].actor_id, ids.landlord);
      assert.match(told[0].title, /cancelled/i);
      // The notice names the home she agreed to and tells her not to go.
      assert.match(told[0].body, /Room above the fictional bakery/);
      assert.match(told[0].body, /9 Fictional Larkspur Lane/);
      assert.match(told[0].body, /Do not travel to it/);
      assert.equal(told[0].read_at, null);
    },
  );
  await t.test("a student cancelling tells the landlord", async () => {
    await as(ids.landlord);
    const when = await scalar(
      `select public.manage_slot($1,now()+interval '13 days',now()+interval '13 days'+interval '30 minutes','virtual','https://example.com/private-meeting')`,
      [property],
    );
    await as(ids.student);
    const appointment = await scalar(`select public.book_viewing($1)`, [when]);
    await db.query(`select public.cancel_booking($1)`, [appointment]);
    // The student acted, so the student is told nothing about her own click.
    assert.equal(
      (
        await db.query(
          "select 1 from public.notifications where booking_id=$1 and kind='booking_cancelled'",
          [appointment],
        )
      ).rows.length,
      0,
    );
    await as(ids.landlord);
    const told = (
      await db.query<Notice>(
        "select * from public.notifications where booking_id=$1 and kind='booking_cancelled'",
        [appointment],
      )
    ).rows;
    assert.equal(told.length, 1);
    assert.equal(told[0].actor_id, ids.student);
  });
  await t.test("completing a viewing tells the student", async () => {
    await as(ids.landlord);
    const when = await scalar(
      `select public.manage_slot($1,now()+interval '15 days',now()+interval '15 days'+interval '30 minutes','in-person',null)`,
      [property],
    );
    await as(ids.student);
    const appointment = await scalar(`select public.book_viewing($1)`, [when]);
    await db.exec("reset role");
    await db.query(
      "update viewing_slots set start_time=now()-interval '2 hours',end_time=now()-interval '1 hour' where id=$1",
      [when],
    );
    await as(ids.landlord);
    await db.query(`select public.complete_booking($1)`, [appointment]);
    await as(ids.student);
    const told = (
      await db.query<Notice>(
        "select * from public.notifications where booking_id=$1 and kind='booking_completed'",
        [appointment],
      )
    ).rows;
    assert.equal(told.length, 1);
    assert.match(told[0].body, /marked your viewing/);
  });
  await t.test(
    "retiring a listing under a confirmed viewing tells the student",
    async () => {
      await as(ids.landlord);
      const home = await scalar(
        `insert into public.properties(landlord_id,title,description,city,address,monthly_rent,room_type,bedrooms,bathrooms,available_from) values($1,'Attic room on fictional Rowan Street','A sufficiently detailed fictional listing description','Hamilton','14 Fictional Rowan Street',790,'Private room',1,1,current_date) returning id`,
        [ids.landlord],
      );
      const when = await scalar(
        `select public.manage_slot($1,now()+interval '17 days',now()+interval '17 days'+interval '30 minutes','in-person',null)`,
        [home],
      );
      await as(ids.student);
      const appointment = await scalar(`select public.book_viewing($1)`, [when]);
      await as(ids.landlord);
      await db.query("update properties set status='archived' where id=$1", [
        home,
      ]);
      await as(ids.student);
      const told = (
        await db.query<Notice>(
          "select * from public.notifications where booking_id=$1 and kind='listing_retired'",
          [appointment],
        )
      ).rows;
      assert.equal(told.length, 1);
      assert.match(told[0].body, /14 Fictional Rowan Street/);
      // It says what is true: the viewing still stands, nobody cancelled it.
      assert.match(told[0].body, /has not been cancelled/);
      assert.equal(
        await scalar("select status from bookings where id=$1", [appointment]),
        "confirmed",
      );
      // Unavailable is the same retirement with a different word, and a second
      // edit that does not leave 'active' must not repeat the notice.
      await as(ids.landlord);
      await db.query("update properties set status='unavailable' where id=$1", [
        home,
      ]);
      // Read back as the recipient: a landlord cannot see a student's notices.
      await as(ids.student);
      assert.equal(
        (
          await db.query(
            "select 1 from public.notifications where booking_id=$1 and kind='listing_retired'",
            [appointment],
          )
        ).rows.length,
        1,
      );
    },
  );
  await t.test(
    "a notice belongs to its recipient and cannot be forged, edited or hidden",
    async () => {
      await as(ids.student);
      const mine = await notices();
      assert.ok(mine.length > 0);
      assert.ok(mine.every((n) => n.read_at === null));
      // A stranger sees none of them, by policy rather than by filtering.
      await as(ids.stranger);
      assert.equal((await notices()).length, 0);
      // Nobody can write one. INSERT is granted to no role at all, so a client
      // cannot congratulate itself or invent a cancellation.
      await assert.rejects(
        db.query(
          "insert into public.notifications(recipient_id,kind,title,body) values($1,'booking_cancelled','Forged','Forged')",
          [ids.stranger],
        ),
        /permission denied/,
      );
      // And cannot erase one that is inconvenient.
      await assert.rejects(
        db.query("delete from public.notifications"),
        /permission denied/,
      );
      await as(ids.student);
      const one = (await notices())[0];
      // Marking read is the recipient's own business.
      await db.query(
        "update public.notifications set read_at=now() where id=$1",
        [one.id],
      );
      assert.ok(
        await scalar(
          "select read_at is not null from public.notifications where id=$1",
          [one.id],
        ),
      );
      // The wording is a record, not a field. Only read_at is writable.
      await assert.rejects(
        db.query("update public.notifications set body='Rewritten' where id=$1", [
          one.id,
        ]),
        /permission denied/,
      );
      await as(ids.stranger);
      assert.equal(
        (
          await db.query(
            "update public.notifications set read_at=now() where id=$1 returning id",
            [one.id],
          )
        ).rows.length,
        0,
      );
    },
  );
  await db.close();
});
