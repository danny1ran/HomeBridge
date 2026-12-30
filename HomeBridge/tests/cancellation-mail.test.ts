import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import net from "node:net";
import { createApp } from "../server/src/app";
import {
  findContactDetails,
  smtpSender,
  type MailMessage,
  type Sender,
} from "../server/src/mail/index";

/* THE NOTICE THAT SAYS "DO NOT TRAVEL TO IT", AND WHO IS TOLD.
 *
 * Measured on this machine against the running product and a throwaway SMTP
 * sink before any of this was written, with a landlord, two students and a
 * listing all created through the product's own routes:
 *
 *   a student books                 -> one message, to the landlord
 *   the student cancels             -> NOTHING, and the notice row says
 *                                      "Do not travel to it"
 *   the landlord cancels on a       -> NOTHING, and the notice row says
 *     student                          "Do not travel to it"
 *
 * Four notice rows were written. Two messages left the process. The two that
 * did not were the two that cannot wait: a booking a landlord has not read
 * costs him an appointment he did not know about, and a cancellation the other
 * person has not read costs them the journey. POST /api/bookings had the
 * sending path wired into it and PATCH /api/bookings/:id/cancel did not.
 *
 * These tests pin that the cancel route sends, that it sends to whichever side
 * did not click, and that it holds the same three rules the booking route
 * holds. They are deliberately a sibling of tests/notice-mail.test.ts rather
 * than an edit of it: that file is the booking route's guard and is left alone,
 * so a break that silences one of them is still caught by the other.
 *
 * WHAT THEY DO NOT COVER, and it is not small.
 *   - Nothing here proves a message leaves a deployment. The transport
 *     defaults to off and resolving an address needs a key that belongs to
 *     whoever runs the deployment, so on every deployment that exists today
 *     this route still tells nobody by mail. That is configuration, not code,
 *     and no test in this repository can close it.
 *   - complete_booking and the listing-retired trigger also write notices and
 *     are still mailed to nobody. PATCH /api/bookings/:id/complete is
 *     untouched by this change and no test here asserts anything about it.
 *   - A test cannot tell whether a real relay accepted, queued or dropped a
 *     message. The sink below answers 250 because it is told to.
 */

const STUDENT = "44444444-4444-4444-8444-444444444444";
const BOOKING = "55555555-5555-4555-8555-555555555555";
const SITE = "https://rabbitnest.invalid";

/* The two bodies cancel_booking actually writes, read off public.notifications
 * on the local stack after driving both directions through the product. They
 * differ only in who is named, which is the whole point of the route being
 * addressed by the notice rather than by the handler. */
const TOLD_THE_LANDLORD = {
  kind: "booking_cancelled",
  title: "A viewing was cancelled",
  body: "The student cancelled the viewing of Quiet room off Sterling at 11 Nowhere Lane. Do not travel to it. The time is open again on the listing.",
};
const TOLD_THE_STUDENT = {
  kind: "booking_cancelled",
  title: "A viewing was cancelled",
  body: "Nora Quill cancelled the viewing of Quiet room off Sterling at 11 Nowhere Lane. Do not travel to it. The time is open again on the listing.",
};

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

/** Enough of Supabase for PATCH /api/bookings/:id/cancel. */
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
        email: "pim.harlow@example.invalid",
      });
    if (url.pathname === "/rest/v1/profiles")
      return send(200, { role: "student" });
    if (url.pathname === "/rest/v1/rpc/cancel_booking") return send(200, null);
    send(404, { error: `unhandled ${req.method} ${url.pathname}` });
  });
  return { server, asked };
}

/**
 * The elevated read the sending path needs, with nothing behind it.
 *
 * It answers on the arguments it is given rather than ignoring them, which is
 * the part that earns its keep. The notice is only returned for the booking
 * that was cancelled, and the address is only returned for the id the notice
 * is addressed to: ask for the actor's row, or for another booking, and this
 * answers null exactly as row-level security would. A fake that answered the
 * same row to every question would pass a route that mailed the wrong person,
 * and the first draft of this file was that fake.
 */
function fakeMailDb(
  notice: { kind: string; title: string; body: string },
  email: string,
) {
  const reads: string[] = [];
  const RECIPIENT = "the-other-participant";
  const ACTOR = "the-one-who-clicked";
  const db = {
    from(table: string) {
      reads.push(table);
      return {
        select: () => ({
          eq: (column: string, value: string) => {
            const row =
              table === "notifications"
                ? column === "booking_id" && value === BOOKING
                  ? { ...notice, recipient_id: RECIPIENT, actor_id: ACTOR }
                  : null
                : column === "id" && value === RECIPIENT
                  ? { email }
                  : null;
            const leaf = { maybeSingle: async () => ({ data: row }) };
            return { ...leaf, order: () => ({ limit: () => leaf }) };
          },
        }),
      };
    },
  };
  return { db: db as never, reads };
}

async function cancelWith(options: {
  sender: Sender;
  notice?: { kind: string; title: string; body: string };
  email?: string;
  mailDb?: null;
}) {
  const fake = fakeSupabase();
  await new Promise<void>((r) => fake.server.listen(0, "127.0.0.1", r));
  const fakePort = (fake.server.address() as { port: number }).port;
  const mail =
    options.mailDb === null
      ? { db: null, reads: [] as string[] }
      : fakeMailDb(
          options.notice ?? TOLD_THE_LANDLORD,
          options.email ?? "nora.quill@example.invalid",
        );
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
    const response = await fetch(
      `http://127.0.0.1:${port}/api/bookings/${BOOKING}/cancel`,
      {
        method: "PATCH",
        headers: { Authorization: "Bearer test-token" },
      },
    );
    return {
      response,
      answeredInMs: Date.now() - at,
      asked: fake.asked,
      reads: mail.reads,
    };
  } finally {
    await new Promise<void>((r) => api.close(() => r()));
    await new Promise<void>((r) => fake.server.close(() => r()));
  }
}

/** A real SMTP conversation, recorded. */
function smtpSink() {
  const dialogue: string[] = [];
  const server = net.createServer((socket) => {
    let buffer = "";
    let inData = false;
    socket.write("220 sink\r\n");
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
        if (verb === "EHLO") socket.write("250-sink\r\n250 OK\r\n");
        else if (verb === "DATA") {
          inData = true;
          socket.write("354 go ahead\r\n");
        } else if (verb === "QUIT") {
          socket.write("221 bye\r\n");
          socket.end();
        } else socket.write("250 OK\r\n");
      }
    });
    socket.on("error", () => {});
  });
  return { server, dialogue };
}

/** Drive a cancellation with the product's own SMTP transport behind it. */
async function cancelOverSmtp(notice: typeof TOLD_THE_LANDLORD, to: string) {
  const sink = smtpSink();
  await new Promise<void>((r) => sink.server.listen(0, "127.0.0.1", r));
  const port = (sink.server.address() as { port: number }).port;
  let quit!: () => void;
  const done = new Promise<void>((r) => (quit = r));
  sink.server.on("connection", (s) => s.once("close", () => quit()));
  try {
    const out = await cancelWith({
      sender: smtpSender({
        host: "127.0.0.1",
        port,
        from: "notices@rabbitnest.invalid",
        timeoutMs: 4000,
      }),
      notice,
      email: to,
    });
    await within(done, "the SMTP conversation");
    return { ...out, dialogue: sink.dialogue };
  } finally {
    await new Promise<void>((r) => sink.server.close(() => r()));
  }
}

function decodeBody(dialogue: string[]) {
  const data = dialogue.slice(dialogue.indexOf("DATA") + 1);
  const blank = data.indexOf("");
  return {
    headers: data.slice(0, blank),
    text: Buffer.from(
      data.slice(blank + 1, data.indexOf(".")).join(""),
      "base64",
    ).toString("utf8"),
  };
}

test("A1. a student's cancellation reaches the landlord over a real SMTP dialogue", async () => {
  const { response, dialogue } = await cancelOverSmtp(
    TOLD_THE_LANDLORD,
    "nora.quill@example.invalid",
  );
  assert.equal(response.status, 204);
  assert.ok(
    dialogue.includes("RCPT TO:<nora.quill@example.invalid>"),
    `the landlord was never addressed: ${dialogue.join(" | ")}`,
  );
  const { headers, text } = decodeBody(dialogue);
  assert.ok(headers.includes("Subject: A viewing was cancelled"));
  // The sentence that is the whole reason this route needs a message at all.
  assert.ok(
    text.includes("Do not travel to it."),
    `the message did not carry the warning: ${text}`,
  );
  assert.ok(text.includes(SITE));
});

test("A2. a landlord's cancellation reaches the student, because the notice says who", async () => {
  const { response, dialogue } = await cancelOverSmtp(
    TOLD_THE_STUDENT,
    "tove.brand@example.invalid",
  );
  assert.equal(response.status, 204);
  // The caller's own token belongs to STUDENT in this harness. If the route
  // addressed the caller, or guessed a side, this would be the wrong address.
  assert.ok(
    dialogue.includes("RCPT TO:<tove.brand@example.invalid>"),
    `the student was never addressed: ${dialogue.join(" | ")}`,
  );
  assert.equal(
    dialogue.filter((l) => l.startsWith("RCPT TO:")).length,
    1,
    "the cancellation was addressed to more than one person",
  );
  const { text } = decodeBody(dialogue);
  assert.ok(text.includes("Do not travel to it."));
  // Rule 3 at this end: the person who cancelled is named by the body the
  // database wrote, and no address or telephone number of theirs travels with
  // it. The recipient's own address is in the envelope and the To: header,
  // which is where it belongs; this reads the body only.
  assert.deepEqual(findContactDetails(text), []);
});

test("A3. the cancellation answers before the send and does not wait on it", async () => {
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
  const { response, answeredInMs } = await cancelWith({ sender: slow });
  events.push("answered");
  assert.equal(response.status, 204);
  assert.ok(
    !events.includes("send finished"),
    `the route waited for the send: ${events.join(", ")}`,
  );
  assert.ok(
    answeredInMs < 400,
    `the cancellation took ${answeredInMs}ms, so it waited on a 500ms send`,
  );
  await within(done, "the send");
  assert.deepEqual(events, ["send started", "answered", "send finished"]);
});

test("A4. a send that throws leaves the cancellation done and the row alone", async () => {
  let attempted!: () => void;
  const done = new Promise<void>((r) => (attempted = r));
  const broken: Sender = {
    name: "broken",
    async send() {
      attempted();
      throw new Error("the mail host refused the connection");
    },
  };
  const { response, asked, reads } = await cancelWith({ sender: broken });
  await within(done, "the attempted send");
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(response.status, 204, "a failed send cost the cancellation");
  assert.deepEqual(reads, ["notifications", "profiles"]);
  const writes = asked.filter(
    (a) =>
      !a.startsWith("GET ") &&
      a !== "POST /rest/v1/rpc/cancel_booking" &&
      a !== "POST /auth/v1/user",
  );
  assert.deepEqual(
    writes,
    [],
    `the sending path wrote to the database: ${writes.join(", ")}`,
  );
});

test("A5. with no elevated key, the cancellation still succeeds and nothing is sent", async () => {
  const sent: MailMessage[] = [];
  const counting: Sender = {
    name: "counting",
    async send(m) {
      sent.push(m);
    },
  };
  const { response } = await cancelWith({ sender: counting, mailDb: null });
  await new Promise((r) => setTimeout(r, 120));
  assert.equal(response.status, 204);
  assert.deepEqual(
    sent,
    [],
    "a message was composed with no address resolved behind it",
  );
});

test("A6. the cancellation is sent whoever asked for it, student or landlord", async () => {
  // The same route, driven twice with the two bodies the database writes, must
  // produce two sends and two different recipients. A handler that had decided
  // for itself which side to tell would pass A1 and fail this.
  const seen: string[] = [];
  const recording = (): Sender => ({
    name: "recording",
    async send(m) {
      seen.push(m.to);
    },
  });
  await cancelWith({
    sender: recording(),
    notice: TOLD_THE_LANDLORD,
    email: "nora.quill@example.invalid",
  });
  await new Promise((r) => setTimeout(r, 120));
  await cancelWith({
    sender: recording(),
    notice: TOLD_THE_STUDENT,
    email: "tove.brand@example.invalid",
  });
  await new Promise((r) => setTimeout(r, 120));
  assert.deepEqual(seen, [
    "nora.quill@example.invalid",
    "tove.brand@example.invalid",
  ]);
});
