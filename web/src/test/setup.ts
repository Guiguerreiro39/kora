import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterAll, afterEach, beforeAll } from "vitest";
import { server } from "./msw-server";

beforeAll(() => {
  const win =
    typeof window !== "undefined"
      ? (window as unknown as { happyDOM?: { settings: Record<string, boolean> } })
      : undefined;
  if (win?.happyDOM) {
    win.happyDOM.settings.disableCSSFileLoading = true;
    win.happyDOM.settings.handleDisabledFileLoadingAsSuccess = true;
  }
  server.listen({ onUnhandledRequest: "error" });

  if (typeof Element !== "undefined") {
    Element.prototype.hasPointerCapture ??= () => false;
    Element.prototype.setPointerCapture ??= () => {};
    Element.prototype.releasePointerCapture ??= () => {};
    Element.prototype.scrollIntoView ??= () => {};
  }
});

afterEach(() => {
  cleanup();
  server.resetHandlers();
});

afterAll(() => {
  server.close();
});
