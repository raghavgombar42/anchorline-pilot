import { describe, expect, it } from "vitest";
import { acceptMail } from "@/lib/mail";

const ALIAS = "raghav+anchorline@gmail.com", K = "squad_1@pg27.mesaschool.co";

describe("personal mailbox: alias-only reading", () => {
  it("reads mail sent to the alias", () => expect(acceptMail(["Raghav+Anchorline@gmail.com"], "someone@x.com", ALIAS, K)).toBe(true));
  it("reads Karthik's mail even if sent to the main address", () => expect(acceptMail(["raghav@gmail.com"], "SQUAD_1@pg27.mesaschool.co", ALIAS, K)).toBe(true));
  it("never opens the owner's personal mail", () => expect(acceptMail(["raghav@gmail.com"], "bank@hdfc.com", ALIAS, K)).toBe(false));
  it("ignores a different plus-alias", () => expect(acceptMail(["raghav+midterm@gmail.com"], "a@b.com", ALIAS, K)).toBe(false));
  it("with no alias set (dedicated desk mailbox) reads everything", () => expect(acceptMail(["desk@gmail.com"], "a@b.com", "", K)).toBe(true));
});
