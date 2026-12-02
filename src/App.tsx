import { captionLog } from "./features/captions/caption-debug";
import { CaptionOverlay } from "./ui/captions/CaptionOverlay";
import { Caption2Overlay } from "./ui/captions-2/Caption2Overlay";
import { Island } from "./ui/island/Island";
import { Settings } from "./ui/settings/Settings";

function App() {
  const windowType = new URLSearchParams(window.location.search).get("window");

  if (windowType === "settings") {
    return <Settings />;
  }

  if (windowType === "captions") {
    captionLog("info", "App", "Caption frontend loaded");
    return <CaptionOverlay />;
  }

  if (windowType === "caption2") {
    return <Caption2Overlay />;
  }

  return <Island />;
}

export default App;
