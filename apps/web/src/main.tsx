import React from "react";
import ReactDOM from "react-dom/client";
import { App } from "./App.js";
import { PanelErrorBoundary } from "./components/PanelErrorBoundary.js";
import { UnitPreferenceProvider } from "./lib/unitPreference.js";
import "./styles.css";

const root = document.getElementById("root");
if (root) {
  ReactDOM.createRoot(root).render(
    <React.StrictMode>
      {/* Outermost boundary. Panel-level boundaries inside AppShell catch the instrument
          panels individually, but they live inside the tree they would be catching — an
          error raised by App itself, by the provider, or by a state initialiser would still
          unmount everything. This one guarantees the page always renders something that
          says what happened, instead of React's default blank screen mid-acquisition. */}
      <PanelErrorBoundary name="Tableau de bord">
        {/* The operator's length unit is presentation-only, but it must be available to the
            hook, the traces and the extrema table at once — hence a provider at the root
            rather than a prop threaded into each. */}
        <UnitPreferenceProvider initial="cm">
          <App />
        </UnitPreferenceProvider>
      </PanelErrorBoundary>
    </React.StrictMode>
  );
}
