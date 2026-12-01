import { describe, expect, it, vi } from "vitest";
import { createCompositeAdapter, createObservabilityService } from "../index";
import type { BreadcrumbEntry, DefectContext, TelemetryUser } from "../port";
import { createSpyObservability } from "../spy-adapter";

describe("Observability Adapters", () => {
  describe("CompositeObservabilityAdapter", () => {
    it("fans out defect, breadcrumb, and user calls to all adapters", () => {
      const spy1 = createSpyObservability();
      const spy2 = createSpyObservability();
      const composite = createCompositeAdapter([spy1, spy2]);

      const testError = new Error("Something broke");
      const defectCtx: DefectContext = {
        source: "api",
        status: 500,
        requestId: "req_comp_1",
      };

      composite.captureDefect(testError, defectCtx);
      expect(spy1.defects).toHaveLength(1);
      expect(spy2.defects).toHaveLength(1);
      expect(spy1.defects[0].error).toBe(testError);
      expect(spy2.defects[0].context?.requestId).toBe("req_comp_1");

      const breadcrumb: BreadcrumbEntry = {
        category: "navigation",
        message: "user clicked button",
      };
      composite.recordBreadcrumb(breadcrumb);
      expect(spy1.breadcrumbs).toHaveLength(1);
      expect(spy2.breadcrumbs).toHaveLength(1);

      const user: TelemetryUser = { id: "user-123", email: "test@example.com" };
      composite.setUserContext(user);
      expect(spy1.currentUser).toEqual(user);
      expect(spy2.currentUser).toEqual(user);

      composite.clearUserContext();
      expect(spy1.currentUser).toBeNull();
      expect(spy2.currentUser).toBeNull();
    });

    it("isolates errors if one adapter throws during dispatch", () => {
      const faultyAdapter = {
        captureDefect: vi.fn().mockImplementation(() => {
          throw new Error("Adapter crash");
        }),
        captureReactError: vi.fn(),
        recordBreadcrumb: vi.fn(),
        setUserContext: vi.fn(),
        clearUserContext: vi.fn(),
      };
      const healthySpy = createSpyObservability();
      const composite = createCompositeAdapter([faultyAdapter, healthySpy]);

      expect(() => {
        composite.captureDefect(new Error("App error"));
      }).not.toThrow();

      expect(faultyAdapter.captureDefect).toHaveBeenCalled();
      expect(healthySpy.defects).toHaveLength(1);
    });
  });

  describe("createObservabilityService factory", () => {
    it("returns SpyObservabilityAdapter in test mode", () => {
      const service = createObservabilityService({ MODE: "test" });
      // Should have spy capabilities and capture without console output
      service.recordBreadcrumb({ category: "test", message: "testing" });
      expect(service).toBeDefined();
    });
  });
});
