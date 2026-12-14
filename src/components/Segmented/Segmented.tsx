import { useLayoutEffect, useRef, type ComponentProps } from "react";
import "./Segmented.css";

export function Segmented({ className = "", ...props }: ComponentProps<"div">) {
  const group = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const row = group.current!;
    const selected = row.querySelector<HTMLElement>(":scope > button.selected");
    if (!selected) {
      row.removeAttribute("data-marker");
      return;
    }
    const position = () => {
      if (!selected.offsetWidth) return;
      row.style.setProperty("--segment-x", selected.offsetLeft + "px");
      row.style.setProperty("--segment-y", selected.offsetTop + "px");
      row.style.setProperty("--segment-width", selected.offsetWidth + "px");
      row.style.setProperty("--segment-height", selected.offsetHeight + "px");
      row.setAttribute("data-marker", "");
    };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(row);
    observer.observe(selected);
    return () => observer.disconnect();
  }, [props.children]);
  return <div {...props} ref={group} className={`segmented ${className}`} />;
}
