import { describe, expect, it } from "vitest";
import { formatDoneDate } from "@/shared/lib/format";

describe("formatDoneDate", () => {
  it("formats a Lisbon winter evening as Done 1 Nov", () => {
    expect(formatDoneDate("2026-11-01T23:30:00Z")).toBe("Done 1 Nov");
  });

  it("rolls a summer DST evening into the next Lisbon calendar day", () => {
    expect(formatDoneDate("2026-06-30T23:30:00Z")).toBe("Done 1 Jul");
  });
});
