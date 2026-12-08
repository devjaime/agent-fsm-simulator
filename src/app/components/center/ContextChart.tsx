import { useRef } from "react";
import type { Simulation } from "../../../domain/engine";
import { drawChart } from "../../../ui/chartView";
import { useAnimationFrame } from "../../useAnimationFrame";
import { useI18n } from "../../i18n";

export function ContextChart({ sim, selectedId }: { sim: Simulation; selectedId: string }) {
  const { t } = useI18n();
  const canvas = useRef<HTMLCanvasElement>(null);
  useAnimationFrame(() => canvas.current && drawChart(canvas.current, sim, selectedId));
  return (
    <div className="chart-wrap">
      <div className="section-title">
        {t("chart.title")} <span className="muted">{t("chart.sub")}</span>
      </div>
      <canvas id="chart" ref={canvas} />
    </div>
  );
}
