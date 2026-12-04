import { describe, expect, it } from "vitest";
import { centsToInput, parseMoneyToCents } from "./money";

describe("parseMoneyToCents", () => {
  it.each([
    ["19,90", 1990],
    ["19,9", 1990],
    ["19.90", 1990],
    ["1.5", 150],
    ["1.500", 150000],
    ["1.500,00", 150000],
    ["1.234.567", 123456700],
    ["1.234.567,89", 123456789],
    ["1234,56", 123456],
    ["R$ 7.499,90", 749990],
    ["0", 0],
    ["42", 4200],
  ])("parses %s as %i cents", (input, cents) => {
    expect(parseMoneyToCents(input)).toBe(cents);
  });

  it.each([[""], ["abc"], ["1,2,3"], ["1.50.0"], ["19,999"], ["-5"], ["1.5000"], ["12.34.56"]])(
    "rejects %s",
    (input) => {
      expect(parseMoneyToCents(input)).toBeNull();
    },
  );

  it("round-trips the edit form value", () => {
    expect(parseMoneyToCents(centsToInput(749990))).toBe(749990);
  });
});
