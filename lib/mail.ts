// Email through the desk Gmail with an App Password: SMTP to send, IMAP to read.
// Lesson from the mid-term: an OAuth app in "Testing" mode loses its refresh token after 7 days.
// App Passwords don't expire, so the mailbox keeps working through the whole pilot.

export const mailConfigured = () => !!(process.env.DESK_EMAIL && process.env.DESK_APP_PASSWORD);
export const deskEmail = () => String(process.env.DESK_EMAIL ?? "").trim().toLowerCase();
const appPassword = () => String(process.env.DESK_APP_PASSWORD ?? "").replace(/\s+/g, "");

export const normEmail = (e: string) => e.trim().toLowerCase();
export const emailOf = (s: string) => normEmail(s.match(/<([^>]+)>/)?.[1] ?? s);

export type MailOut = { to: string; subject: string; text: string; html?: string | null; inReplyTo?: string | null; messageId: string };

export async function sendMail(m: MailOut): Promise<{ messageId: string }> {
  const nodemailer = (await import("nodemailer")).default;
  const t = nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user: deskEmail(), pass: appPassword() }, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000 });
  try {
    const info = await t.sendMail({
      from: `"Anchorline Pilot" <${deskEmail()}>`,
      to: m.to,
      subject: m.subject,
      text: m.text,
      html: m.html ?? undefined,
      messageId: m.messageId,
      ...(m.inReplyTo ? { inReplyTo: m.inReplyTo, references: [m.inReplyTo] } : {}),
    });
    return { messageId: info.messageId ?? m.messageId };
  } finally {
    t.close();
  }
}

export type MailIn = { uid: number; messageId: string; from: string; fromName: string; subject: string; date: string; text: string; auth: string };

/** Unread mail in the inbox from the last few days. Messages are NOT marked read here: the caller does that after recording them. */
export async function fetchUnread(sinceDays = 4, max = 20): Promise<MailIn[]> {
  const { ImapFlow } = await import("imapflow");
  const { simpleParser } = await import("mailparser");
  const client = new ImapFlow({ host: "imap.gmail.com", port: 993, secure: true, auth: { user: deskEmail(), pass: appPassword() }, logger: false, socketTimeout: 25_000 });
  await client.connect();
  const out: MailIn[] = [];
  try {
    const lock = await client.getMailboxLock("INBOX");
    try {
      const uids = (await client.search({ seen: false, since: new Date(Date.now() - sinceDays * 86400_000) }, { uid: true })) || [];
      for (const uid of uids.slice(-max)) {
        const msg = await client.fetchOne(String(uid), { source: true }, { uid: true });
        if (!msg || !msg.source) continue;
        const p = await simpleParser(msg.source);
        const from = p.from?.value?.[0];
        out.push({
          uid,
          messageId: p.messageId ?? `uid-${uid}@desk`,
          from: normEmail(from?.address ?? ""),
          fromName: from?.name ?? "",
          subject: p.subject ?? "",
          date: (p.date ?? new Date()).toISOString(),
          text: (p.text ?? String(p.html ?? "").replace(/<[^>]+>/g, " ")).slice(0, 8000),
          auth: String(p.headers.get("authentication-results") ?? "").slice(0, 600),
        });
      }
    } finally {
      lock.release();
    }
  } finally {
    await client.logout().catch(() => {});
  }
  return out;
}

export async function markSeen(uids: number[]): Promise<void> {
  if (!uids.length) return;
  const { ImapFlow } = await import("imapflow");
  const client = new ImapFlow({ host: "imap.gmail.com", port: 993, secure: true, auth: { user: deskEmail(), pass: appPassword() }, logger: false, socketTimeout: 25_000 });
  await client.connect();
  try {
    const lock = await client.getMailboxLock("INBOX");
    try {
      await client.messageFlagsAdd(uids.join(","), ["\\Seen"], { uid: true });
    } finally {
      lock.release();
    }
  } finally {
    await client.logout().catch(() => {});
  }
}

/** Cheap login check for /api/health. */
export async function imapLogin(): Promise<void> {
  const { ImapFlow } = await import("imapflow");
  const client = new ImapFlow({ host: "imap.gmail.com", port: 993, secure: true, auth: { user: deskEmail(), pass: appPassword() }, logger: false, socketTimeout: 15_000 });
  await client.connect();
  await client.logout().catch(() => {});
}

/** Text that is the new part of a reply (drops quoted history and signatures' quoted blocks). */
export function newPart(text: string): string {
  const lines = text.replace(/\r/g, "").split("\n");
  const out: string[] = [];
  for (const l of lines) {
    if (/^On .{5,200} wrote:\s*$/.test(l) || /^-{2,}\s*Original Message/i.test(l) || /^From: .*@/.test(l)) break;
    if (l.startsWith(">")) continue;
    out.push(l);
  }
  return out.join("\n").trim();
}

/** The From header says Karthik's address AND the receiving server didn't record a DMARC/DKIM failure for it. */
export function isFromKarthik(m: Pick<MailIn, "from" | "auth">, karthik = process.env.KARTHIK_EMAIL ?? "squad_1@pg27.mesaschool.co"): { ok: boolean; why: string } {
  if (normEmail(m.from) !== normEmail(karthik)) return { ok: false, why: `sender ${m.from || "unknown"} is not Karthik's address` };
  if (/dmarc=fail|dkim=fail|spf=fail/i.test(m.auth)) return { ok: false, why: "claims to be Karthik but failed sender authentication (possible spoof)" };
  return { ok: true, why: "from Karthik's address, sender authentication not failed" };
}
