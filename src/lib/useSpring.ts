import { useLayoutEffect, useMemo } from "react";

// Critical damping, integrated analytically so retargeting keeps both the
// displayed value and its velocity, including on high refresh rate screens.
function createSpring() {
  let frame = 0;
  let position = 0;
  let velocity = 0;
  let last = 0;

  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
  }

  function grab(value: number) {
    stop();
    position = value;
    velocity = 0;
    last = performance.now();
  }

  function track(value: number, time = performance.now()) {
    stop();
    const dt = time - last;
    velocity = dt > 0 && dt < 90 ? (value - position) * 1000 / dt : 0;
    position = value;
    last = time;
  }

  function to(target: number, draw: (value: number) => void, response = 0.38) {
    stop();
    const start = Number(document.timeline.currentTime ?? performance.now());
    const omega = 2 * Math.PI / response;
    const delta = position - target;
    // Bound noisy event samples so a flick cannot carry a panel off screen.
    const limit = Math.abs(delta) * omega;
    const speed = performance.now() - last < 90 ? Math.max(-limit, Math.min(limit, velocity)) : 0;
    const slope = speed + omega * delta;
    function tick(time: number) {
      const t = Math.max(0, time - start) / 1000;
      const decay = Math.exp(-omega * t);
      position = target + (delta + slope * t) * decay;
      velocity = (speed - omega * slope * t) * decay;
      last = performance.now();
      if (t < response * 1.5 && (Math.abs(position - target) > 0.001 || Math.abs(velocity) > 0.01)) {
        draw(position);
        frame = requestAnimationFrame(tick);
      } else {
        position = target;
        velocity = 0;
        frame = 0;
        draw(target);
      }
    }
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) tick(start + response * 2000);
    else frame = requestAnimationFrame(tick);
  }

  return { stop, grab, track, to, get value() { return position; } };
}

export function useSpring() {
  const spring = useMemo(createSpring, []);
  useLayoutEffect(() => spring.stop, [spring]);
  return spring;
}
