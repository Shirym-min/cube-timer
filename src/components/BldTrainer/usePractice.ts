import { useEffect, useRef } from "react";
import type { generateCommutator } from "../../lib/bld";

// Reuse the expensive cycle lookup tables for the whole training session.
export function useCommutator() {
  const worker = useRef<Worker | null>(null);
  const id = useRef(0);
  useEffect(
    () => () => {
      worker.current?.terminate();
      worker.current = null;
    },
    [],
  );
  const compute: typeof generateCommutator = (orbit, letters) =>
    new Promise((resolve, reject) => {
      const w = (worker.current ??= new Worker(
        new URL("../../lib/bldCommutator.worker.ts", import.meta.url),
        { type: "module" },
      ));
      const request = ++id.current;
      function finish() {
        w.removeEventListener("message", receive);
        w.removeEventListener("error", fail);
      }
      function receive(e: MessageEvent) {
        if (e.data.id !== request) return;
        finish();
        if (e.data.error) reject(Error(e.data.error));
        else resolve(e.data.result);
      }
      function fail() {
        finish();
        w.terminate();
        worker.current = null;
        reject(Error("3-style の手順を作成できませんでした。"));
      }
      w.addEventListener("message", receive);
      w.addEventListener("error", fail);
      w.postMessage({ id: request, orbit, letters });
    });
  return compute;
}
