import { describe, expect, it } from "vitest";
import { centsToInput, formatCents, parseDollars } from "@/modules/finance/money";

// ADR 0003: money is whole cents, and typed amounts never pass through fractions.

describe("parseDollars", () => {
  it.each([
    ["25", 2500],
    ["25.5", 2550],
    ["0.01", 1],
    ["$1,025.50", 102550],
    [" 19.99 ", 1999],
    ["1.15", 115], // 1.15 * 100 is 114.99999999999999 in floating point
  ])("reads %s", (text, cents) => expect(parseDollars(text)).toBe(cents));

  it.each(["", "0", "0.00", "-5", "1.234", "12,5", "abc", "1e3", "10000000"])("refuses %j", (text) =>
    expect(parseDollars(text)).toBeNull(),
  );
});

it("writes cents as dollars", () => {
  expect(formatCents(102550)).toBe("$1,025.50");
  expect(centsToInput(2550)).toBe("25.50");
});
