import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import net from "node:net";
import { readFileSync, readdirSync } from "node:fs";
import { EventEmitter } from "node:events";
import { createApp } from "../server/src/app";
import { deliverAfterResponse } from "../server/src/mail/deliver";
import {
  ContactDetailInBody,
  chooseSender,
  composeNotice,
  composeTitleOnly,
  findContactDetails,
  smtpSender,
  type MailMessage,
  type Sender,
} from "../server/src/mail/index";

// The product writes a notice into public.notifications and, until the code
// this file covers, stopped there. A landlord learned that a student had asked
// to view his room only if he happened to open the site. These tests cover the
// path that tells him, and they exist mostly to pin the three rules that path
// holds to, because all three are the kind of rule a later edit removes without
// noticing:
//
//   1. the send never happens inside the request that wrote the row,
//   2. a send that fails leaves the row alone,
//   3. the other party's contact details never reach the body.
//
// Each rule has a test below that fails if the rule is taken out. That was
// checked by taking each one out, not assumed.

const STUDENT = "11111111-1111-4111-8111-111111111111";
const BOOKING = "22222222-2222-4222-8222-222222222222";
const SLOT = "33333333-3333-4333-8333-333333333333";
const SITE = "https://rabbitnest.invalid";

// Every wait below is bounded. This suite runs under --test-timeout=0, so a
// test that waits on something a break stopped producing would hang the whole
// run for ever instead of failing it, and a guard that hangs is not a guard.
// That is not hypothetical: the first break tried against this file, awaiting
// the send inside the route, hung here until it was killed, which is why this
// helper exists.
function within<T>(work: Promise<T>, label: string, ms = 4000): Promise<T> {
  return Promise.race([
    work,
    new Promise<T>((_, reject) =>
      setTimeout(
        () => reject(new Error(`${label} did not happen within ${ms}ms`)),
        ms,
      ),
    ),
  ]);
}

/** A notice shaped like the ones 007's book_viewing actually writes. */
const NOTICE = {
  kind: "booking_confirmed",
  title: "A viewing was booked",
  body: "Nadia Oyelaran booked a viewing of Room in a quiet student house (in_person). Their name and email are on your appointments page for as long as the viewing stands.",
};

/* ------------------------------------------------------------------ *
 * A. Rule 3: contact details do not go in the body.
 * ------------------------------------------------------------------ */

test("A1. a body carrying an email address is refused, and names what it found", () => {
  const body = `${NOTICE.body} Reach her at nadia.oyelaran@example.invalid.`;
  assert.throws(
    () => composeNotice({ ...NOTICE, body }, "owner@example.invalid", SITE),
    (e: unknown) => {
      assert.ok(e instanceof ContactDetailInBody);
      assert.deepEqual(e.found, ["nadia.oyelaran@example.invalid"]);
      return true;
    },
  );
});

test("A2. a telephone number is refused however it is written", () => {
  // Every one of these is seven or more digits in a run, which is the shortest
  // a real subscriber number gets.
  for (const number of [
    "+1 905 525 9140",
    "(905) 525-9140",
    "905.525.9140",
    "9055259140",
    "5259140",
  ]) {
    const body = `${NOTICE.body} Call ${number}.`;
    assert.throws(
      () => composeNotice({ ...NOTICE, body }, "owner@example.invalid", SITE),
      ContactDetailInBody,
      `a body carrying ${number} was composed anyway`,
    );
  }
});

test("A3. the guard does not trip on rents, counts, dates or clock times", () => {
  // A guard that refuses ordinary notices is a guard somebody switches off.
  for (const body of [
    "Nadia booked a viewing of a 3 bedroom home at 900 a month.",
    "The viewing is on 2026-12-29 at 14:30.",
    "The viewing is on 2026-12-29T14:30:00.",
    "Unit 404, 1280 Main Street West.",
    "Your viewing of 24 photographs has moved to your past appointments.",
  ])
    assert.deepEqual(
      findContactDetails(body),
      [],
      `the guard refused an ordinary notice: ${body}`,
    );
});

test("A4. the body a migration writes today passes the guard", () => {
  // Rule 3 is only worth anything if the bodies in the database obey it, and
  // those bodies are written in SQL where this guard cannot reach. So read the
  // migrations: every notice body is built inside a call to public.add_notice
  // or inserted into public.notifications directly, and neither may interpolate
  // an address column.
  const dir = "supabase/migrations";
  const files = readdirSync(dir).filter((f) => f.endsWith(".sql"));
  assert.ok(files.length >= 18, "the migrations moved");
  const sites: Array<{ file: string; text: string }> = [];
  for (const file of files) {
    const sql = readFileSync(`${dir}/${file}`, "utf8");
    for (const marker of [
      "public.add_notice(",
      "insert into public.notifications(",
    ]) {
      let at = sql.indexOf(marker);
      while (at >= 0) {
        // Walk to the matching bracket so the whole argument list is read,
        // newlines and all, rather than one line of it.
        let depth = 0;
        let end = at + marker.length - 1;
        for (; end < sql.length; end += 1) {
          if (sql[end] === "(") depth += 1;
          else if (sql[end] === ")") {
            depth -= 1;
            if (depth === 0) break;
          }
        }
        // The function definition itself is not a call site.
        const text = sql.slice(at, end + 1);
        if (!/^public\.add_notice\(p_recipient uuid/.test(text))
          sites.push({ file, text });
        at = sql.indexOf(marker, end);
      }
    }
  }
  assert.ok(sites.length >= 4, `only ${sites.length} notice bodies found`);
  for (const { file, text } of sites) {
    // pr.email, p.email, profiles.email: any of them concatenated into a
    // notice body is a contact detail that outlives the retention window.
    assert.ok(
      !/\.email\b/.test(text),
      `${file} interpolates an address column into a notice body`,
    );
    assert.ok(
      !/\bphone\b/.test(text),
      `${file} interpolates a telephone number into a notice body`,
    );
  }
});

test("A5. the composed message carries the recipient's address and no other", () => {
  const message = composeNotice(NOTICE, "owner@example.invalid", SITE);
  assert.equal(message.to, "owner@example.invalid");
  assert.equal(message.subject, NOTICE.title);
  assert.deepEqual(findContactDetails(message.text), []);
  assert.ok(message.text.includes(SITE), "the reader is not sent to the site");
});

test("A6. the fallback message keeps nothing it was given", () => {
  const message = composeTitleOnly(
    { ...NOTICE, title: "Call nadia@example.invalid", body: NOTICE.body },
    "owner@example.invalid",
    SITE,
  );
  assert.deepEqual(findContactDetails(message.subject), []);
  assert.deepEqual(findContactDetails(message.text), []);
  assert.ok(!message.text.includes("Nadia"));
});

/* ------------------------------------------------------------------ *
 * B. Rules 1 and 2, through the real booking route.
 * ------------------------------------------------------------------ */

/**
 * Enough of Supabase for POST /api/bookings: who the token belongs to, that
 * they are a student, and the RPC that books the viewing and writes the notice.
 * Records every path it was asked for, so a test can tell a read from a write.
 */
function fakeSupabase() {
  const asked: string[] = [];
  const server = createServer((req, res) => {
    const url = new URL(req.url!, "http://127.0.0.1");
    asked.push(`${req.method} ${url.pathname}`);
    const send = (code: number, body: unknown) => {
      res.writeHead(code, { "Content-Type": "application/json" });
      res.end(JSON.stringify(body));
    };
    if (url.pathname === "/auth/v1/user")
      return send(200, {
        id: STUDENT,
        aud: "authenticated",
        email: "nadia.oyelaran@example.invalid",
      });
    if (url.pathname === "/rest/v1/profiles")
      return send(200, { role: "student" });
    if (url.pathname === "/rest/v1/rpc/book_viewing") return send(200, BOOKING);
    send(404, { error: `unhandled ${req.method} ${url.pathname}` });
  });
  return { server, asked };
}

/** The elevated read the sending path needs, with nothing behind it. */
function fakeMailDb(
  notice = NOTICE,
  email = "marta.kovalenko@example.invalid",
) {
  const reads: string[] = [];
  const db = {
    from(table: string) {
      reads.push(table);
      const row =
        table === "notifications"
          ? { ...notice, recipient_id: "landlord" }
          : { email };
      const leaf = { maybeSingle: async () => ({ data: row }) };
      return {
        select: () => ({
          eq: () => ({
            ...leaf,
            order: () => ({ limit: () => leaf }),
          }),
        }),
      };
    },
  };
  return { db: db as never, reads };
}

async function bookWith(options: {
  sender: Sender;
  mailDb?: ReturnType<typeof fakeMailDb>;
}) {
  const fake = fakeSupabase();
  await new Promise<void>((r) => fake.server.listen(0, "127.0.0.1", r));
  const fakePort = (fake.server.address() as { port: number }).port;
  const mail = options.mailDb ?? fakeMailDb();
  const app = createApp({
    url: `http://127.0.0.1:${fakePort}`,
    key: "test-public-key",
    origins: ["http://127.0.0.1:5173"],
    sender: options.sender,
    site: SITE,
    mailDb: mail.db,
  });
  const api: Server = app.listen(0, "127.0.0.1");
  await new Promise<void>((r) => api.once("listening", r));
  const port = (api.address() as { port: number }).port;
  try {
    const at = Date.now();
    const response = await fetch(`http://127.0.0.1:${port}/api/bookings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer test-token",
      },
      body: JSON.stringify({ slot_id: SLOT }),
    });
    const body = await response.json();
    return {
      response,
      body,
      answeredInMs: Date.now() - at,
      asked: fake.asked,
      reads: mail.reads,
    };
  } finally {
    await new Promise<void>((r) => api.close(() => r()));
    await new Promise<void>((r) => fake.server.close(() => r()));
  }
}

test("B1. the booking answers before the send, and does not wait on it", async () => {
  // A sender that takes longer than any reasonable response. If the send were
  // awaited inside the route, the answer could not arrive before it finished.
  const events: string[] = [];
  let finished!: () => void;
  const done = new Promise<void>((r) => (finished = r));
  const slow: Sender = {
    name: "slow",
    async send() {
      events.push("send started");
      await new Promise((r) => setTimeout(r, 500));
      events.push("send finished");
      finished();
    },
  };
  const { response, body, answeredInMs } = await bookWith({ sender: slow });
  events.push("answered");
  assert.equal(response.status, 201);
  assert.deepEqual(body, { id: BOOKING });
  // The ordering assertion is the one that matters. The timing is a second
  // reading of the same fact and is given room so a loaded machine does not
  // fail it.
  assert.ok(
    !events.includes("send finished"),
    `the route waited for the send: ${events.join(", ")}`,
  );
  assert.ok(
    answeredInMs < 400,
    `the booking took ${answeredInMs}ms, so it waited on a 500ms send`,
  );
  await within(done, "the send");
  assert.deepEqual(events, ["send started", "answered", "send finished"]);
});

test("B2. a send that throws leaves the booking answered and the row alone", async () => {
  const lines: string[] = [];
  let attempted!: () => void;
  const done = new Promise<void>((r) => (attempted = r));
  const broken: Sender = {
    name: "broken",
    async send() {
      attempted();
      throw new Error("the mail host refused the connection");
    },
  };
  const { response, body, asked, reads } = await bookWith({ sender: broken });
  await within(done, "the attempted send");
  // Give the catch a turn of the loop to run.
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(response.status, 201, "the student was told the booking failed");
  assert.deepEqual(body, { id: BOOKING });
  // Rule 2 in the only terms that matter: the sending path touched no
  // notification. It read one and wrote nothing, anywhere.
  assert.deepEqual(reads, ["notifications", "profiles"]);
  const writes = asked.filter(
    (a) =>
      !a.startsWith("GET ") &&
      a !== "POST /rest/v1/rpc/book_viewing" &&
      a !== "POST /auth/v1/user",
  );
  assert.deepEqual(
    writes,
    [],
    `the sending path wrote to the database: ${writes.join(", ")}`,
  );
  assert.ok(lines.length === 0);
});

test("B3. with no address resolved, the booking still succeeds and nothing is sent", async () => {
  const sent: MailMessage[] = [];
  const counting: Sender = {
    name: "counting",
    async send(m) {
      sent.push(m);
    },
  };
  const empty = {
    db: {
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: null }),
            order: () => ({
              limit: () => ({ maybeSingle: async () => ({ data: null }) }),
            }),
          }),
        }),
      }),
    } as never,
    reads: [] as string[],
  };
  const { response } = await bookWith({ sender: counting, mailDb: empty });
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(response.status, 201);
  assert.deepEqual(sent, [], "a message was sent with no address resolved");
});

test("B4. a body with contact details in it still tells the recipient something", async () => {
  // Rule 3 refusing a body must not become a person who was never told, which
  // is rule 2 pointing the other way.
  const sent: MailMessage[] = [];
  let got!: () => void;
  const done = new Promise<void>((r) => (got = r));
  const capture: Sender = {
    name: "capture",
    async send(m) {
      sent.push(m);
      got();
    },
  };
  const leaky = fakeMailDb({
    ...NOTICE,
    body: "Nadia booked a viewing. Her email is nadia.oyelaran@example.invalid.",
  });
  const { response } = await bookWith({ sender: capture, mailDb: leaky });
  await within(done, "the fallback send");
  assert.equal(response.status, 201);
  assert.equal(sent.length, 1);
  assert.deepEqual(findContactDetails(sent[0].text), []);
  assert.ok(!sent[0].text.includes("nadia.oyelaran"));
  assert.equal(sent[0].subject, "A viewing was booked");
});

/* ------------------------------------------------------------------ *
 * C. The transport itself, against a socket that speaks SMTP.
 * ------------------------------------------------------------------ */

/**
 * The smallest thing that speaks enough SMTP to be sent to. Records the whole
 * dialogue, so a test can read what actually went over the wire rather than
 * what the sender believes it wrote.
 */
function smtpSink(options: { refuseAt?: string } = {}) {
  const dialogue: string[] = [];
  const server = net.createServer((socket) => {
    let buffer = "";
    let inData = false;
    socket.write("220 sink ready\r\n");
    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      for (;;) {
        const end = buffer.indexOf("\r\n");
        if (end < 0) return;
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        dialogue.push(line);
        if (inData) {
          if (line === ".") {
            inData = false;
            socket.write("250 queued\r\n");
          }
          continue;
        }
        const verb = line.split(/[ :]/)[0].toUpperCase();
        if (options.refuseAt && line.toUpperCase().startsWith(options.refuseAt))
          socket.write("550 refused\r\n");
        else if (verb === "EHLO") socket.write("250-sink\r\n250 OK\r\n");
        else if (verb === "DATA") {
          inData = true;
          socket.write("354 go ahead\r\n");
        } else if (verb === "QUIT") {
          socket.write("221 bye\r\n");
          socket.end();
        } else socket.write("250 OK\r\n");
      }
    });
  });
  return { server, dialogue };
}

async function sendToSink(
  message: MailMessage,
  options: { refuseAt?: string } = {},
) {
  const sink = smtpSink(options);
  await new Promise<void>((r) => sink.server.listen(0, "127.0.0.1", r));
  const port = (sink.server.address() as { port: number }).port;
  try {
    const sender = smtpSender({
      host: "127.0.0.1",
      port,
      from: "notices@rabbitnest.invalid",
      timeoutMs: 4000,
    });
    const error = await sender.send(message).then(
      () => null,
      (e: Error) => e,
    );
    return { dialogue: sink.dialogue, error };
  } finally {
    await new Promise<void>((r) => sink.server.close(() => r()));
  }
}

test("C1. a notice goes over a real SMTP dialogue and arrives readable", async () => {
  const message = composeNotice(
    NOTICE,
    "marta.kovalenko@example.invalid",
    SITE,
  );
  const { dialogue, error } = await sendToSink(message);
  assert.equal(error, null);
  assert.ok(dialogue.includes("EHLO rabbitnest"));
  assert.ok(dialogue.includes("MAIL FROM:<notices@rabbitnest.invalid>"));
  assert.ok(dialogue.includes("RCPT TO:<marta.kovalenko@example.invalid>"));
  assert.ok(dialogue.includes("DATA"));
  assert.ok(dialogue.includes("QUIT"));
  const data = dialogue.slice(dialogue.indexOf("DATA") + 1);
  const blank = data.indexOf("");
  const headers = data.slice(0, blank);
  assert.ok(headers.includes("Subject: A viewing was booked"));
  assert.ok(headers.includes("To: marta.kovalenko@example.invalid"));
  // The body is what the recipient will actually read, so decode it rather
  // than trusting that something plausible was written.
  const decoded = Buffer.from(
    data.slice(blank + 1, data.indexOf(".")).join(""),
    "base64",
  ).toString("utf8");
  assert.equal(decoded, message.text);
  assert.deepEqual(findContactDetails(decoded), []);
});

test("C2. a newline in a subject cannot add a header or a recipient", async () => {
  const { dialogue, error } = await sendToSink({
    to: "marta.kovalenko@example.invalid",
    subject: "A viewing was booked\r\nBcc: someone.else@example.invalid",
    text: "A viewing was booked.",
  });
  assert.equal(error, null);
  assert.ok(
    !dialogue.some((l) => /^Bcc:/i.test(l)),
    "a header was injected through the subject",
  );
  assert.equal(
    dialogue.filter((l) => l.startsWith("RCPT TO:")).length,
    1,
    "a second recipient was added through the subject",
  );
});

test("C3. an SMTP host that refuses the recipient fails the send and says so", async () => {
  const message = composeNotice(
    NOTICE,
    "marta.kovalenko@example.invalid",
    SITE,
  );
  const { error } = await sendToSink(message, { refuseAt: "RCPT TO" });
  assert.ok(error, "a refused recipient looked like a successful send");
  assert.match(error.message, /answered 550/);
});

test("C4. the transport is chosen in one place and defaults to sending nothing", async () => {
  const lines: string[] = [];
  const log = (l: string) => lines.push(l);
  assert.equal(chooseSender({}, log).name, "off");
  assert.equal(chooseSender({ RN_MAIL_TRANSPORT: "log" }, log).name, "log");
  assert.equal(
    chooseSender({
      RN_MAIL_TRANSPORT: "smtp",
      RN_SMTP_HOST: "127.0.0.1",
      RN_SMTP_PORT: "1025",
    }).name,
    "smtp 127.0.0.1:1025",
  );
  // The default has to be honest about having sent nothing, because a quiet
  // default is how a product ends up believing it notifies people.
  await chooseSender({}, log).send({
    to: "marta.kovalenko@example.invalid",
    subject: "A viewing was booked",
    text: "body",
  });
  assert.match(lines.join("\n"), /not sent, no transport configured/);
  assert.match(lines.join("\n"), /notices page/);
});

test("C5. nothing is looked up or sent until the response has finished", async () => {
  // B1 reads the rule from the outside, through the route, and it cannot tell
  // a send that began during the request from one that began after it, because
  // neither delays the answer. This reads the rule from the inside: the lookup
  // is the first thing the path does, and it must not happen while the
  // response is still open. Hanging the work off anything other than the
  // response finishing fails here.
  const events: string[] = [];
  const res = Object.assign(new EventEmitter(), { writableEnded: false });
  deliverAfterResponse({
    res: res as never,
    lookup: async () => {
      events.push("looked up");
      return { notice: NOTICE, to: "marta.kovalenko@example.invalid" };
    },
    sender: {
      name: "noting",
      async send() {
        events.push("sent");
      },
    },
    site: SITE,
    log: () => {},
  });
  await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual(
    events,
    [],
    "the path ran while the response was still open",
  );
  res.writableEnded = true;
  res.emit("finish");
  await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual(events, ["looked up", "sent"]);
});
