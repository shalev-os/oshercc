import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { siteTheme } from "../deployment-console/theme-preference.js";

siteTheme(window);

createRoot(document.getElementById("root")!).render(<App />);
