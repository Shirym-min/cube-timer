import { useSyncExternalStore, type CSSProperties } from "react";
import type { Settings } from "../../lib/model";
import { mobileQuery, panels, overlaps, visiblePanels } from "../../lib/timerLayout";

const mobile = matchMedia(mobileQuery);
const landscape = matchMedia("(orientation: landscape) and (max-height: 540px) and (pointer: coarse)");
function subscribe(update: () => void) {
  mobile.addEventListener("change", update);
  landscape.addEventListener("change", update);
  return () => {
    mobile.removeEventListener("change", update);
    landscape.removeEventListener("change", update);
  };
}

export function useTimerLayout(settings: Settings, focus: boolean, records: boolean) {
  const mode = useSyncExternalStore(subscribe, () => landscape.matches ? "compact" : mobile.matches ? "phone" : "desktop");
  const phone = mode === "phone";
  const layout = phone ? settings.phoneLayout : settings.desktopLayout;
  if (focus || mode === "compact" || (phone && records) || !layout ||
    overlaps(layout, visiblePanels(phone, settings.showDiagram, settings.showTrend, settings.hiddenStats))) return;
  const style: Record<string, string> = {};
  for (const key of panels) {
    const { x, y, w, h } = layout[key];
    style["--area-" + key] = [y + 1, x + 1, y + h + 1, x + w + 1].join(" / ");
  }
  return style as CSSProperties;
}
