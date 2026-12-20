import { describe, expect, it } from "vitest";
import { hasNavigationModifier } from "@/shared/lib/keyboard";

describe("keyboard helpers", () => {
  it("detects browser navigation modifiers (Meta, Ctrl, Alt) while allowing unmodified keys", () => {
    expect(hasNavigationModifier({ metaKey: false, ctrlKey: false, altKey: false })).toBe(false);
    expect(hasNavigationModifier({ metaKey: true, ctrlKey: false, altKey: false })).toBe(true);
    expect(hasNavigationModifier({ metaKey: false, ctrlKey: true, altKey: false })).toBe(true);
    expect(hasNavigationModifier({ metaKey: false, ctrlKey: false, altKey: true })).toBe(true);
  });
});
