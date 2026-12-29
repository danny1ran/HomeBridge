// How a message leaves the process.
//
// A sender is one method. That is the whole interface, and it is the point: the
// product does not know or care whether a message goes to a catcher on this
// machine, to an SMTP relay, or to a transactional provider behind an HTTP API.
// Choosing one is a single line in chooseSender, and until somebody chooses,
// the product sends nothing and says so rather than pretending.
//
// There is deliberately no provider here. Adding one needs an account and a key
// that belong to whoever runs the deployment, and those are not ours to create.
// What is here is the shape a provider slots into, and a transport that can be
// watched working without an account: plain SMTP, which every catcher and every
// relay speaks.
import net from "node:net";
import type { MailMessage } from "./compose.js";
export type Sender = {
  // Named so a log line can say which transport was in use.
  name: string;
  send(message: MailMessage): Promise<void>;
};
// Said when no transport is configured. This is the default, and it is honest:
// the row was written, nothing was sent, and the log says which notice it was.
export function noSender(log: (line: string) => void = console.log): Sender {
  return {
    name: "off",
    async send(message) {
      log(
        `RabbitNest mail: not sent, no transport configured. Notice "${message.subject}" is on the recipient's notices page.`,
      );
    },
  };
}
// Writes the message to the log instead of sending it. Useful on a development
// machine where there is no catcher running, and the only transport that cannot
// fail.
export function logSender(log: (line: string) => void = console.log): Sender {
  return {
    name: "log",
    async send(message) {
      log(
        `RabbitNest mail (log transport) to ${message.to}: ${message.subject}`,
      );
    },
  };
}
// A header value a person did not type cannot be trusted to be one line. A
// newline inside a header is how a second header, or a second recipient, gets
// added by whoever controlled the text.
const oneLine = (v: string) => v.replace(/[\r\n]+/g, " ").trim();
// Non-ASCII in a header has to be encoded or it arrives as mojibake.
const header = (v: string) =>
  /^[\x20-\x7e]*$/.test(v)
    ? v
    : `=?UTF-8?B?${Buffer.from(v, "utf8").toString("base64")}?=`;
class SmtpError extends Error {}
// Minimal SMTP, written against node:net rather than pulled in as a dependency.
// It speaks the part of the protocol a catcher and a relay both need and
// nothing else: no authentication and no STARTTLS, because the only transport
// this round can watch working is a catcher on loopback. A relay on the open
// internet needs both, and that is noted for whoever adds one.
export function smtpSender(options: {
  host: string;
  port: number;
  from: string;
  timeoutMs?: number;
}): Sender {
  return {
    name: `smtp ${options.host}:${options.port}`,
    send: (message) => sendOverSmtp(options, message),
  };
}
function sendOverSmtp(
  options: { host: string; port: number; from: string; timeoutMs?: number },
  message: MailMessage,
): Promise<void> {
  const to = oneLine(message.to);
  const from = oneLine(options.from);
  const body = Buffer.from(message.text, "utf8").toString("base64");
  const data = [
    `From: ${from}`,
    `To: ${to}`,
    `Subject: ${header(oneLine(message.subject))}`,
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="utf-8"',
    "Content-Transfer-Encoding: base64",
    "",
    // Base64 is wrapped, so no line of the body can be long enough to be
    // folded by a relay, and no line can begin with a full stop and end the
    // message early.
    ...(body.match(/.{1,76}/g) ?? [""]),
  ].join("\r\n");
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({
      host: options.host,
      port: options.port,
    });
    socket.setTimeout(options.timeoutMs ?? 10_000);
    // Each step says which reply code it is waiting for. A reply that is not
    // that code fails the send, and a failed send leaves the notice alone.
    const steps: Array<{ send?: string; expect: number }> = [
      { expect: 220 },
      { send: "EHLO rabbitnest", expect: 250 },
      { send: `MAIL FROM:<${from}>`, expect: 250 },
      { send: `RCPT TO:<${to}>`, expect: 250 },
      { send: "DATA", expect: 354 },
      { send: `${data}\r\n.`, expect: 250 },
      { send: "QUIT", expect: 221 },
    ];
    let at = 0;
    let buffer = "";
    let settled = false;
    const fail = (e: Error) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      reject(e);
    };
    socket.on("error", fail);
    socket.on("timeout", () => fail(new SmtpError("The SMTP host timed out.")));
    socket.on("close", () => {
      if (!settled) fail(new SmtpError("The SMTP host closed the connection."));
    });
    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      // A reply may arrive over several lines. Only a line whose fourth
      // character is a space ends one.
      for (;;) {
        const end = buffer.indexOf("\r\n");
        if (end < 0) return;
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        if (line[3] === "-") continue;
        const code = Number(line.slice(0, 3));
        const step = steps[at];
        if (code !== step.expect)
          return fail(
            new SmtpError(
              `The SMTP host answered ${line} where ${step.expect} was expected.`,
            ),
          );
        at += 1;
        const next = steps[at];
        if (!next) {
          if (settled) return;
          settled = true;
          socket.end();
          return resolve();
        }
        socket.write(`${next.send}\r\n`);
      }
    });
  });
}
// The one line somebody changes to choose a transport. Everything above exists
// so that this is the only place the choice is written down.
export function chooseSender(
  env: Record<string, string | undefined> = process.env,
  log: (line: string) => void = console.log,
): Sender {
  switch ((env.RN_MAIL_TRANSPORT || "off").toLowerCase()) {
    case "smtp":
      return smtpSender({
        host: env.RN_SMTP_HOST || "127.0.0.1",
        port: Number(env.RN_SMTP_PORT || 1025),
        from: env.RN_MAIL_FROM || "notices@rabbitnest.invalid",
      });
    case "log":
      return logSender(log);
    default:
      return noSender(log);
  }
}
