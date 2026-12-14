import { Box, ChartNoAxesCombined, Keyboard, Layers, Settings, Timer, LayoutGrid } from "lucide-react";
import { isToolPage, pageURL, type FollowPage, type Page } from "../../navigation";

const destinations = [
  ["timer", "タイマー", Timer, "1"],
  ["stats", "統計", ChartNoAxesCombined, "2"],
  ["sessions", "セッション", Layers, "3"],
  ["practice", "ツール", LayoutGrid, "4"],
] as const;

export function Sidebar({ page, locked, followPage, openHelp, openSettings }: {
  page: Page;
  locked: boolean;
  followPage: FollowPage;
  openHelp: () => void;
  openSettings: () => void;
}) {
  const selected = destinations.findIndex(([key]) =>
    page === key ||
    (key === "stats" && page === "stats-records") ||
    (key === "practice" && isToolPage(page))
  );
  return (
    <aside className="rail">
      <a
        href={locked ? undefined : pageURL("timer")}
        className="brand"
        aria-label="SPLIT タイマー"
        aria-disabled={locked || undefined}
        onClick={(e) => followPage(e, "timer")}
      >
        <span className="brand-icon">
          <Box size={24} strokeWidth={1.7} />
        </span>

      </a>
      <nav aria-label="メインナビゲーション">
        <div className="nav-marker" aria-hidden="true" style={{ "--index": selected, "--count": destinations.length } as React.CSSProperties} />
        {destinations.map(([key, label, Icon, shortcut], index) => {
          const active = index === selected;
          return (
            <a
              key={key}
              href={locked ? undefined : pageURL(key)}
              aria-disabled={locked || undefined}
              aria-label={label}
              title={label}
              aria-current={active ? "page" : undefined}
              className={active ? "active" : ""}
              onClick={(e) => followPage(e, key)}
            >
              <Icon size={19} />
              <span className="tab-label" aria-hidden="true">{label}</span>

              <kbd className="shortcut-hint nav-shortcut" aria-hidden="true">{shortcut}</kbd>
            </a>
          );
        })}
      </nav>
      <div className="rail-bottom">
        <button aria-label="操作ガイド" disabled={locked} onClick={openHelp}>
          <Keyboard size={19} />

        </button>
        <button aria-label="設定" title="全体設定" disabled={locked} onClick={openSettings}>
          <Settings size={19} />
          <span className="tab-label" aria-hidden="true">設定</span>

        </button>

      </div>
    </aside>
  );
}
