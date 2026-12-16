import { describe, expect, it } from "vitest";
import { J } from "../lib/db";

// Regression: on Supabase (postgres.js) a jsonb string such as an ISO timestamp arrives as a plain
// JS string. Parsing it again threw "Unexpected non-whitespace character after JSON at position 4"
// and stopped the news step on every tick of 15–16 Dec.
describe("J (jsonb value reader)", () => {
  it("keeps a plain timestamp string", () => expect(J("2026-12-15T14:00:00.000Z")).toBe("2026-12-15T14:00:00.000Z"));
  it("parses JSON text from PGlite", () => expect(J('{"a":1}')).toEqual({ a: 1 }));
  it("parses a JSON-encoded string", () => expect(J('"x"')).toBe("x"));
  it("passes objects through", () => expect(J({ b: 2 })).toEqual({ b: 2 }));
  it("passes null through", () => expect(J(null)).toBe(null));
});
