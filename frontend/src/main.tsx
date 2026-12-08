import { createRoot } from "react-dom/client";
import App from "./App";
import PwaStatus from "./PwaStatus";
import "./base.css";
import "./table.css";
import "./panels.css";
import "./dialogs.css";
import "./responsive.css";
import "./live.css";
import "./desktop.css";
import "./compact-desktop.css";
import "./header.css";

createRoot(document.getElementById("root")!).render(
  <>
    <App />
    <PwaStatus />
  </>,
);
