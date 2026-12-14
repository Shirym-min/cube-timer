import { useEffect, useId, useLayoutEffect, useRef, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useSpring } from "../../lib/useSpring";
import type { Phase } from "../../lib/useTimer";
import "./ContactLight.css";

// Red and green encode the horizontal and vertical offsets of a shallow, asymmetric indentation.
// Reuse one small map, moving the lens rather than resampling on every frame.
let map: string | undefined;
function lensMap() {
  if (map) return map;
  const canvas = document.createElement("canvas");
  const size = 128;
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const image = ctx.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const x = ((i % size) + 0.5) / (size / 2) - 1;
    const y = (Math.floor(i / size) + 0.5) / (size / 2) - 1;
    const falloff = Math.exp(-4 * (x * x + 1.4 * y * y + 0.6 * x * y));
    image.data[4 * i] = 127.5 + (x + 0.3 * y) * 530 * falloff;
    image.data[4 * i + 1] = 127.5 + (y + 0.2 * x) * 620 * falloff;
    image.data[4 * i + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  map = canvas.toDataURL();
  return map;
}

type Props = {
  phase: Phase;
  hold: number;
  inspecting: boolean;
  start: RefObject<HTMLDivElement | null>;
  press: RefObject<{ x: number; y: number } | null>;
  clock: RefObject<HTMLDivElement | null>;
};

export function ContactLight({ phase, hold, inspecting, press, clock, start }: Props) {
  const id = useId();
  const radius = useSpring();
  const stop = useRef<HTMLDivElement>(null);
  const texture = useRef<SVGFEImageElement>(null);
  const previous = useRef({ phase, inspecting });

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const src = lensMap();
    if (src) texture.current?.setAttribute("href", src);
  }, []);

  useLayoutEffect(() => {
    const { phase: last, inspecting: wasInspecting } = previous.current;
    previous.current = { phase, inspecting };
    const light = start.current!;
    if (phase === "holding" || (phase === "ready" && last !== "holding") || phase === "stopped") {
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const target = phase === "stopped" ? stop.current! : light;
      const point = press.current;
      if (point) {
        target.style.left = point.x + "px";
        target.style.top = point.y + "px";
      } else {
        const rect = clock.current!.getBoundingClientRect();
        target.style.left = rect.left + rect.width / 2 + "px";
        target.style.top = rect.top + rect.height / 2 + "px";
      }
    }
    const draw = (value: number) => {
      light.style.scale = String(Math.max(0.04, value));
    };
    if (phase === "holding" || phase === "ready") {
      if (light.dataset.state === "released" && getComputedStyle(light).visibility === "hidden") {
        radius.grab(0);
      }
      light.dataset.state = phase;
      if (phase === "holding") radius.to(0.78, draw, Math.max(0.18, hold / 1000));
      else radius.to(0.95, draw);
    } else if (last === "ready" && (phase === "running" || (phase === "inspection" && !wasInspecting))) {
      light.dataset.state = "released";
      radius.to(2.08, draw, 0.81);
    } else if (last === "holding" || last === "ready") {
      delete light.dataset.state;
      radius.to(0, draw, 0.32);
    }
  }, [phase, hold, inspecting, clock, press, start, radius]);

  return createPortal(
    <div aria-hidden="true" className="contact-light" style={{
      "--lens": `url("#${id}")`,
    } as React.CSSProperties}>
      <svg width="0" height="0">
        <filter id={id} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
          <feImage result="map" ref={texture} width="100%" height="100%" preserveAspectRatio="none" />
          <feDisplacementMap in="SourceGraphic" in2="map" scale="2.6" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </svg>
      <div ref={start} className="contact-lens" />
      <div ref={stop} className="contact-lens" data-state={phase === "stopped" ? "stop" : undefined} />
    </div>,
    document.body,
  );
}
