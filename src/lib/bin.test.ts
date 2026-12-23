import { describe, expect, it } from "vitest";
import { binCutoff, daysLeftInBin } from "./bin";

describe("recycle bin retention", () => {
  const deletedAt = new Date("2026-12-01T00:00:00.000Z");

  it("counts remaining whole days and hits zero at the 30-day mark", () => {
    expect(daysLeftInBin(deletedAt, new Date("2026-12-01T00:00:00.000Z"))).toBe(30);
    expect(daysLeftInBin(deletedAt, new Date("2026-12-30T23:00:00.000Z"))).toBe(1);
    expect(daysLeftInBin(deletedAt, new Date("2026-12-31T00:00:00.000Z"))).toBe(0);
    expect(daysLeftInBin(deletedAt, new Date("2027-01-05T00:00:00.000Z"))).toBe(0);
  });

  it("cutoff is 30 days before now", () => {
    expect(binCutoff(new Date("2026-12-31T00:00:00.000Z")).toISOString()).toBe("2026-12-01T00:00:00.000Z");
  });
});
