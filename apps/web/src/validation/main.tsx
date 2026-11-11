import React from "react";
import ReactDOM from "react-dom/client";
import { ValidationWorkbench } from "./ValidationWorkbench.js";
// The base stylesheet defines the design tokens (--bg-canvas, --axis-x, --text-primary,
// ...). The validation page reuses those tokens so it cannot drift from the main dashboard,
// so it MUST load them too; validation.css on its own only consumes them.
import "../styles.css";
import "./validation.css";

document.title = "SBG - Banc de validation";

const root = document.getElementById("root");
if (root) {
  ReactDOM.createRoot(root).render(
    <React.StrictMode>
      <ValidationWorkbench />
    </React.StrictMode>
  );
}
