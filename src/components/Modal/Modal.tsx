import { useEffect, useRef, useId, type PointerEvent, type ReactNode } from "react";
import { useSpring } from "../../lib/useSpring";
import { X } from "lucide-react";
export function Modal({
  title,
  children,
  onClose,
  wide = false,
  className = "",
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const travel = useSpring();
  const body = useRef<HTMLDivElement>(null);
  const closeId = useRef(0);
  const caughtSheet = useRef(false);
  const swipe = useRef<{ id: number; start: number; offset: number; height: number }>(null);

  function positionSheet(y: number, height: number) {
    const panel = ref.current!;
    panel.style.setProperty("--sheet-drag", y + "px");
    panel.style.setProperty("--shade", String(Math.max(0.12, 1 - y / height)));
  }

  function startSwipe(event: PointerEvent<HTMLElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    const panel = ref.current!;
    const target = event.target as Element;
    if (target.closest("dialog") !== panel) return;
    caughtSheet.current = false;
    if (panel.hasAttribute("data-closing")) {
      // The top edge can move a finger width between aiming and contact.
      const bounds = panel.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right ||
          event.clientY < bounds.top - 56 || event.clientY > bounds.bottom) return;
    } else if (!target.closest(".modal-header") || target.closest("button")) return;
    caughtSheet.current = true;
    const matrix = new DOMMatrixReadOnly(getComputedStyle(panel).transform);
    const height = panel.offsetHeight;
    const offset = matrix.m42 + height * (1 - matrix.m22);
    closeId.current++;
    panel.removeAttribute("data-closing");
    body.current!.inert = false;
    travel.grab(offset);
    panel.setAttribute("data-dragging", "");
    positionSheet(offset, height);
    swipe.current = { id: event.pointerId, start: event.clientY, offset, height };
    panel.setPointerCapture(event.pointerId);
  }

  function moveSwipe(event: PointerEvent<HTMLElement>) {
    const drag = swipe.current;
    if (drag?.id !== event.pointerId) return;
    travel.track(Math.max(0, drag.offset + event.clientY - drag.start));
    positionSheet(travel.value, drag.height);
  }

  function finishSwipe(event: PointerEvent<HTMLElement>, cancelled = false) {
    const drag = swipe.current;
    if (drag?.id !== event.pointerId) return;
    swipe.current = null;
    if (!cancelled && event.clientY - drag.start >= 64) return dismiss();
    const panel = ref.current!;
    travel.to(0, y => {
      positionSheet(y, drag.height);
      if (!y) {
        // Commit the spring endpoint before restoring CSS transitions.
        void getComputedStyle(panel).transform;
        panel.removeAttribute("data-dragging");
      }
    });
  }

  function dismiss() {
    const el = ref.current;
    if (!el || el.hasAttribute("data-closing")) return;
    swipe.current = null;
    travel.stop();
    el.removeAttribute("data-dragging");
    el.setAttribute("data-closing", "");
    // Keep the handle reachable while the sheet leaves the viewport.
    body.current!.inert = true;
    const id = ++closeId.current;
    void getComputedStyle(el).transform;
    void Promise.allSettled(el.getAnimations().map((animation) => animation.finished))
      .then(() => {
        if (id !== closeId.current || ref.current !== el || !el.open) return;
        el.close();
        onClose();
      });
  }
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className={`modal-sheet ${wide ? "wide" : ""} ${className}`}
      onCancel={(e) => {
        e.preventDefault();
        dismiss();
      }}
      onPointerDown={startSwipe} onPointerMove={moveSwipe}
      onPointerUp={finishSwipe} onPointerCancel={e => finishSwipe(e, true)}
      onLostPointerCapture={e => { if (e.target === e.currentTarget) finishSwipe(e, true); }}
      onClick={(e) => {
        if (caughtSheet.current && e.detail) return;
        if (e.target === e.currentTarget) {
          const b = e.currentTarget.getBoundingClientRect();
          if (
            e.clientX < b.left ||
            e.clientX > b.right ||
            e.clientY < b.top ||
            e.clientY > b.bottom
          )
            dismiss();
        }
      }}
    >
      <header className="modal-header">
        <h2 id={titleId}>{title}</h2>
        <button className="icon-button" aria-label="閉じる" onClick={dismiss}>
          <X size={20} />
        </button>
      </header>
      <div ref={body} className="modal-body">{children}</div>
    </dialog>
  );
}
