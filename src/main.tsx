import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import PortfolioErrorBoundary from "./components/PortfolioErrorBoundary";
import "./index.css";
import { siteTheme } from "../deployment-console/theme-preference.js";

siteTheme(window);

createRoot(document.getElementById("root")!).render(<PortfolioErrorBoundary><App /></PortfolioErrorBoundary>);
