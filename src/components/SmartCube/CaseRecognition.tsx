import { memo, useEffect, useId, useState } from "react";
import { RecallCube } from "../RecallCube";
import { down } from "../../lib/smartLogic";
import { recallFaces, type TopColor, type RecallFaces } from "../../lib/recallFaces";
import { harrisBaumRecognition, harrisBaumStickers } from "../../lib/zbllRecognition";
import type { analyze } from "../../lib/smartAnalysis";
import { LiveCube } from "./SmartCube";

const topByCross: Record<string, TopColor> = {
  D: "white",
  U: "yellow",
  F: "blue",
  B: "green",
  L: "red",
  R: "orange",
};

type Detail = Awaited<ReturnType<typeof analyze>>["details"][number];

export const CaseRecognition = memo(function CaseRecognition({
  name,
  setup,
}: {
  name: string;
  setup: string;
}) {
  const zbll = name.startsWith("ZBLL");
  const coll = name.includes("COLL");
  const slot = /^(WV|VLS)/.test(name);
  const [faces, setFaces] = useState<RecallFaces>();
  useEffect(() => {
    if (!zbll && !coll && !slot) return;
    let active = true;
    setFaces(undefined);
    void recallFaces("", "white", setup).then((result) => {
      if (active) setFaces(result);
    });
    return () => {
      active = false;
    };
  }, [setup, zbll, coll, slot]);
  if (!zbll && !coll && !slot) return null;
  const code = faces && zbll ? harrisBaumRecognition(faces).code : null;
  const positions = (indices: number[], labels: string[]) => {
    if (!faces) return "";
    return labels.filter((_, i) => faces.U[indices[i]] === faces.U[4]).join("、") || "なし";
  };
  const corners = positions([0, 2, 6, 8], ["左奥", "右奥", "左手前", "右手前"]);
  const edges = positions([1, 3, 5, 7], ["奥", "左", "右", "手前"]);
  const matching =
    faces &&
    (["F", "R", "B", "L"] as const).filter(
      (side) => faces[side][0] === faces[side][2] && faces[side][0] !== faces.U[4],
    );
  return (
    <div className="bt-case">
      <RecallCube
        alg=""
        auf={setup}
        top="white"
        view="net"
        sides={4}
        rows={1}
        markStickers={zbll ? harrisBaumStickers : undefined}
      />
      <div>
        {zbll && code && <strong>Harris/Baum　{code}</strong>}
        {faces && <small>上面色が上を向くコーナー　{corners}</small>}
        {slot && faces && <small>上面色が上を向くエッジ　{edges}</small>}
        {coll && matching && <small>両端のコーナーが同色の側面　{matching.join("、") || "なし"}</small>}
        {zbll && code && (
          <small>
            {code.includes("x") ? "①と③、②と④" : "①と②、③と④"}を比較。C は同色、A は隣接色、O は対面色です。
          </small>
        )}
      </div>
    </div>
  );
});

function Permutation({
  permutation,
  color,
}: {
  color: string;
  permutation: NonNullable<Detail["permutation"]>;
}) {
  const id = useId();
  const squares = [
    [8, 2, 0, 6],
    [7, 5, 1, 3],
  ];
  const point = (i: number) => [(i % 3) * 30 + 15, Math.floor(i / 3) * 30 + 15];
  return (
    <svg className="bt-top" viewBox="0 0 90 90" role="img" aria-label={`PLLの上面。${permutation.auf || "AUFなし"}での移動先`}>
      <defs>
        <marker id={id} markerWidth="4" markerHeight="4" refX="3" refY="2" orient="auto-start-reverse">
          <path d="M0 0L4 2L0 4Z" fill="#172033" />
        </marker>
      </defs>
      {Array.from({ length: 9 }, (_, i) => (
        <rect
          key={i}
          x={(i % 3) * 30 + 1}
          y={Math.floor(i / 3) * 30 + 1}
          width="28"
          height="28"
          rx="4"
          fill={color}
          stroke="#172033"
        />
      ))}
      {[permutation.corners, permutation.edges].map((pieces, orbit) =>
        pieces.map((piece, i) => {
          if (piece === i || piece >= 4) return null;
          const swap = pieces[piece] === i;
          if (swap && piece < i) return null;
          const [x, y] = point(squares[orbit][i]);
          const [tx, ty] = point(squares[orbit][piece]);
          const length = Math.hypot(tx - x, ty - y);
          const dx = (tx - x) / length,
            dy = (ty - y) / length;
          return (
            <line
              key={i}
              x1={x + dx * 5}
              y1={y + dy * 5}
              x2={tx - dx * 5}
              y2={ty - dy * 5}
              stroke="#172033"
              strokeWidth="2.4"
              markerStart={swap ? `url(#${id})` : undefined}
              markerEnd={`url(#${id})`}
            />
          );
        }),
      )}
    </svg>
  );
}

export const StagePicture = memo(function StagePicture({
  stage,
  detail,
  face,
  children,
}: {
  children: React.ReactNode;
  face: string;
  stage: Awaited<ReturnType<typeof analyze>>["stages"][number];
  detail: Detail;
}) {
  if (stage.name === "Cross") return children;
  const top = topByCross[face];
  const pair = stage.name.startsWith("F2L");
  return (
    <>
      <div className="bt-case">
        {pair ? (
          <LiveCube alg={stage.from} highlight={stage.gained} frame={down[face]} />
        ) : detail.permutation ? (
          <Permutation permutation={detail.permutation} color={top} />
        ) : (
          <RecallCube alg="" auf={stage.from} top={top} view="top" sides={4} rows={1} mask="orientation" />
        )}
        {children}
      </div>
      {detail.detected && (
        <CaseRecognition name={detail.detected.name} setup={down[face] + " " + stage.from} />
      )}
    </>
  );
});
