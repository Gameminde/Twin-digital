import "@fontsource-variable/geologica/shrp.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "@fontsource/ibm-plex-mono/600.css";
import ReactDOM from "react-dom/client";
import { App } from "./App.js";
import { PanelErrorBoundary } from "./components/PanelErrorBoundary.js";
import { UnitPreferenceProvider } from "./lib/unitPreference.js";
import "./styles.css";

if (typeof document !== "undefined") {
  document.title = "LEM · Bureau d'Étude & Bassin à Houle";
}

const root = document.getElementById("root");
if (root) {
  ReactDOM.createRoot(root).render(
    <PanelErrorBoundary name="LEM · Bureau d'Étude & Bassin à Houle">
      <UnitPreferenceProvider initial="cm">
        <App />
      </UnitPreferenceProvider>
    </PanelErrorBoundary>,
  );
}
