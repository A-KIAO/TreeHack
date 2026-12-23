import { createRoot } from "react-dom/client";
import { Workbench } from "../components/workbench";
import { parseBundle } from "../contracts/index.ts";
import { previewWorkspace } from "./store.ts";
import messages from "../../mocks/messages.json";
import assets from "../../mocks/assets.json";
import topics from "../../mocks/topics.json";
import script from "../../mocks/script.json";
import result from "../../mocks/result.json";

const base = parseBundle({ messages, assets, topics, script, result });
const store = {
  getItem(k: string) {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  setItem(k: string, v: string) {
    localStorage.setItem(k, v);
  },
};
createRoot(document.getElementById("root")!).render(
  <Workbench
    profile="体验访客"
    initial={previewWorkspace(base, store)}
    preview
    updateDraft={async (change) => previewWorkspace(base, store, change)}
  />,
);
