import { analyze, comparisonTraces, suggest, trends } from "./smartAnalysis";
import { speedChart, type CfopProfile } from "./cfopProfile";

let chart: CfopProfile;
let references: ReturnType<typeof comparisonTraces> | undefined;
self.onmessage = async ({ data }) => {
  try {
    if (data.chart) {
      if (data.profile) {
        chart = data.profile;
        references = data.references ? comparisonTraces(data.references) : undefined;
      }
      const result = speedChart(chart, await references, data.aligned, data.radius);
      self.postMessage({ id: data.id, result });
      return;
    }
    const result = data.samples
      ? await trends(data.samples)
      : data.sample
        ? await analyze(data.sample)
        : await suggest(data.alg, data.face, data.rotation);
    self.postMessage({ result, id: data.id, request: data.id ? data : undefined });
  } catch {
    self.postMessage({ error: "状態を解析できませんでした。", id: data.id, request: data.id ? data : undefined });
  }
};
