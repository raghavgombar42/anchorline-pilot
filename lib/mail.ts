// Email through the desk Gmail with an App Password: SMTP to send, IMAP to read.
// Lesson from the mid-term: an OAuth app in "Testing" mode loses its refresh token after 7 days.
// App Passwords don't expire, so the mailbox keeps working through the whole pilot.

export const mailConfigured = () => !!(process.env.DESK_EMAIL && process.env.DESK_APP_PASSWORD);
export const deskEmail = () => String(process.env.DESK_EMAIL ?? "").trim().toLowerCase();
/**
 * Optional alias, e.g. name+anchorline@gmail.com. Set it when the desk mailbox is a personal account:
 * the system then sends from the alias and only ever opens mail addressed to the alias or sent by
 * Karthik's exact address, so the owner's other email is never read, stored, shown or marked read.
 */
export const deskAlias = () => String(process.env.DESK_ALIAS ?? "").trim().toLowerCase();
/** The address the desk shows, sends from and asks to be replied to. */
export const deskAddress = () => deskAlias() || deskEmail();
/** Mail from before go-live (e.g. tests from other builds) is never read. */
export const MAIL_FLOOR = new Date("2026-12-15T00:00:00Z");
/** Alias mode: open only mail addressed to the alias or sent by Karthik. No alias: the mailbox is the desk's own, read it all. */
export function acceptMail(to: string[], from: string, alias: string, karthik: string): boolean {
  if (!alias) return true;
  return to.map(normEmail).includes(normEmail(alias)) || normEmail(from) === normEmail(karthik);
}
const appPassword = () => String(process.env.DESK_APP_PASSWORD ?? "").replace(/\s+/g, "");

export const normEmail = (e: string) => e.trim().toLowerCase();
export const emailOf = (s: string) => normEmail(s.match(/<([^>]+)>/)?.[1] ?? s);

export type MailOut = { to: string; subject: string; text: string; html?: string | null; inReplyTo?: string | null; messageId: string };

export async function sendMail(m: MailOut): Promise<{ messageId: string }> {
  const nodemailer = (await import("nodemailer")).default;
  const t = nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user: deskEmail(), pass: appPassword() }, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000 });
  try {
    const info = await t.sendMail({
      from: { name: "Anchorline Capital desk", address: deskAddress() },
      replyTo: deskAddress(),
      envelope: { from: deskEmail(), to: m.to },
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

export type MailIn = { uid: number; folder: string; messageId: string; from: string; fromName: string; subject: string; date: string; text: string; auth: string };

const imap = async () => {
  const { ImapFlow } = await import("imapflow");
  return new ImapFlow({ host: "imap.gmail.com", port: 993, secure: true, auth: { user: deskEmail(), pass: appPassword() }, logger: false, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000 });
};

/** Gmail's spam folder, found by its IMAP special-use flag (its name is localised). */
async function spamFolder(client: any): Promise<string | null> {
  const list = await client.list();
  const j = list.find((b: any) => b.specialUse === "\\Junk") ?? list.find((b: any) => /\/(spam|junk)$/i.test(b.path));
  return j?.path ?? null;
}

/**
 * Unread mail from the last few days in the INBOX **and the Spam folder**. Mid-term lesson: Gmail filed
 * 7 of 13 automated test emails in Spam although SPF/DKIM/DMARC passed, and a build that read only the
 * inbox never saw them. Messages are NOT marked read here: the caller does that after recording them.
 */
/**
 * `done` receives the Message-IDs found and returns those already handled. In alias mode the search does
 * not depend on Gmail's read/unread flag: Gmail marks self-sent mail as read on arrival, and on a personal
 * inbox the owner may open Karthik's email on their phone before the next check. What has been handled is
 * tracked in the database instead, so an email that was opened by a person is still acted on.
 */
export async function fetchUnread(sinceDays = 4, max = 20, done: (ids: string[]) => Promise<Set<string>> = async () => new Set()): Promise<MailIn[]> {
  const { simpleParser } = await import("mailparser");
  const client = await imap();
  await client.connect();
  const out: MailIn[] = [];
  try {
    const folders = ["INBOX"];
    const spam = await spamFolder(client).catch(() => null);
    if (spam) folders.push(spam);
    for (const folder of folders) {
      const lock = await client.getMailboxLock(folder);
      try {
        const since = new Date(Math.max(Date.now() - sinceDays * 86400_000, MAIL_FLOOR.getTime()));
        const karthik = normEmail(process.env.KARTHIK_EMAIL ?? "squad_1@pg27.mesaschool.co");
        const query: Record<string, unknown> = deskAlias() ? { since, or: [{ to: deskAlias() }, { from: karthik }] } : { seen: false, since };
        const all = ((await client.search(query, { uid: true })) || []).slice(-60);
        const ids = new Map<number, string>();
        if (all.length) for await (const m of client.fetch(all.join(","), { envelope: true }, { uid: true })) ids.set(m.uid, m.envelope?.messageId ?? `uid-${folder}-${m.uid}@desk`);
        const handled = await done([...ids.values()]);
        const uids = all.filter((u) => !handled.has(ids.get(u) ?? ""));
        for (const uid of uids.slice(-max)) {
          const msg = await client.fetchOne(String(uid), { source: true }, { uid: true });
          if (!msg || !msg.source) continue;
          const p = await simpleParser(msg.source);
          const from = p.from?.value?.[0];
          // Second guard on top of the server-side search: in alias mode, anything not to the alias and not from Karthik is skipped unread.
          const to = [p.to, p.cc].flatMap((x: any) => (Array.isArray(x) ? x : x ? [x] : [])).flatMap((x: any) => x.value ?? []).map((v: any) => normEmail(v.address ?? ""));
          if (!acceptMail(to, from?.address ?? "", deskAlias(), karthik)) continue;
          out.push({
            uid,
            folder,
            messageId: p.messageId ?? `uid-${folder}-${uid}@desk`,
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
    }
  } finally {
    await client.logout().catch(() => {});
  }
  return out;
}

/** Mark handled mail as read; move Karthik's mail that Gmail put in Spam back to the inbox (and teach Gmail it isn't spam). */
export async function finishMail(items: { folder: string; uid: number; rescue?: boolean }[]): Promise<void> {
  if (!items.length) return;
  const client = await imap();
  await client.connect();
  try {
    const byFolder = new Map<string, typeof items>();
    for (const i of items) byFolder.set(i.folder, [...(byFolder.get(i.folder) ?? []), i]);
    for (const [folder, list] of byFolder) {
      const lock = await client.getMailboxLock(folder);
      try {
        await client.messageFlagsAdd(list.map((i) => i.uid).join(","), ["\\Seen"], { uid: true });
        const rescue = list.filter((i) => i.rescue && folder !== "INBOX");
        if (rescue.length) await client.messageMove(rescue.map((i) => i.uid).join(","), "INBOX", { uid: true });
      } finally {
        lock.release();
      }
    }
  } finally {
    await client.logout().catch(() => {});
  }
}

/** Cheap login check for /api/health. */
export async function imapLogin(): Promise<void> {
  const client = await imap();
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
