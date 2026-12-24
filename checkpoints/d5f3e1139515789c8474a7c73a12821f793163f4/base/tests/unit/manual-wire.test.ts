import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { formatManualWireCsv } from "../../src/treasury-manual-wire/manual-wire.js";

describe("legacy treasury-manual-wire", () => {
  it("formats manual wire CSV rows", () => {
    const csv = formatManualWireCsv([
      { reference: "w1", iban: "DE89", amountCents: 1500, currency: "EUR" },
    ]);
    assert.equal(csv, "reference,iban,amount_cents,currency\nw1,DE89,1500,EUR");
  });
});
