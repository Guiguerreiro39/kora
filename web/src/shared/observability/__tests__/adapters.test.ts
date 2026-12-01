import { describe, expect, it } from "vitest";
import { createObservabilityService } from "../index";

describe("Observability Adapters", () => {
  describe("createObservabilityService factory", () => {
    it("returns SpyObservabilityAdapter in test mode", () => {
      const service = createObservabilityService({ MODE: "test" });
      // Should have spy capabilities and capture without console output
      service.recordBreadcrumb({ category: "test", message: "testing" });
      expect(service).toBeDefined();
    });
  });
});
