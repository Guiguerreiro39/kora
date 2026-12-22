import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { FlowStudioApp } from "./flow-studio-app.tsx";
import "./styles/studio.css";

const rootElement = document.getElementById("root");
if (!rootElement) {
  throw new Error("Missing #root mount element");
}

createRoot(rootElement).render(
  <StrictMode>
    <FlowStudioApp />
  </StrictMode>,
);
