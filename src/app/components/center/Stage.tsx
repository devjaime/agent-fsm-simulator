import { useEffect, useRef } from "react";
import type { Simulation } from "../../../domain/engine";
import { TreeView } from "../../../ui/treeView";
import { useAnimationFrame } from "../../useAnimationFrame";
import { useI18n } from "../../i18n";

/** Agent tree canvas: orchestrator + subagents, each ring is that agent's context fill. */
export function Stage({ sim, selectedId, onSelect }: { sim: Simulation; selectedId: string; onSelect: (id: string) => void }) {
  const { t } = useI18n();
  const canvas = useRef<HTMLCanvasElement>(null);
  const view = useRef<TreeView | null>(null);

  useEffect(() => {
    view.current = new TreeView(canvas.current!);
  }, []);
  useEffect(() => view.current?.reset(), [sim]);
  useAnimationFrame((now) => view.current?.draw(sim, selectedId, now));

  return (
    <div className="stage">
      <canvas
        id="tree"
        ref={canvas}
        onClick={(e) => {
          const id = view.current?.hitTest(e.clientX, e.clientY);
          if (id) onSelect(id);
        }}
      />
      <div className="stage-hint">{t("stage.hint")}</div>
    </div>
  );
}
