import { createPortal } from "react-dom";
import { sampleSolve } from "../../lib/sampleSolve";
import { Modal } from "../Modal/Modal";
import { SolveAnalysis } from "./Analysis";

export default function Example({ close }: { close: () => void }) {
  return createPortal(
    <Modal wide className="bt-dialog" title="ソルブ分析 · サンプル" onClose={close}>
      <SolveAnalysis solve={sampleSolve} />
    </Modal>,
    document.body,
  );
}
