import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles.css";
import "./ai-review.css";
import "./protocols.css";
import "./editor.css";
import "./batch.css";
createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
