import { test, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { writeFileSync } from "node:fs";
import { sampleSolve } from "../src/lib/sampleSolve";
import { analyze } from "../src/lib/smartAnalysis";
import { recallFaces } from "../src/lib/recallFaces";
import { AnalysisSheet } from "../src/components/SmartCube/AnalysisSheet";
test("desktop and mobile sheets render the measured stages and cancellation", async () => {
  const analysis = await analyze({ smart: sampleSolve.smart!, scramble: sampleSolve.scramble });
  const faces = await recallFaces("", "white", sampleSolve.scramble);
  for (const mobile of [true, false]) {
    const sheet = renderToStaticMarkup(
      <AnalysisSheet sample analysis={analysis} faces={faces} mobile={mobile} />,
    );
    expect(sheet).toContain("12.433");
    expect(sheet).toContain("F2L 3");
    expect(sheet).toContain("相殺した回転");
    expect(sheet).toContain("T Perm");
    if (process.env.EXPORT_CUBE_SHEETS === "1")
      writeFileSync("docs/screenshots/analysis-" + (mobile ? "mobile" : "desktop") + ".svg", sheet);
  }
});
