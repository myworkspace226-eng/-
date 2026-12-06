import React from 'react';
import { ReportPrintChartPayload } from '../../types/hr';

interface ReportChartsProps {
  chart: ReportPrintChartPayload;
}

function barBgClass(tone?: 'navy' | 'green' | 'amber' | 'red'): string {
  switch (tone) {
    case 'green':
      return 'bg-emerald-700';
    case 'amber':
      return 'bg-amber-600';
    case 'red':
      return 'bg-red-600';
    default:
      return 'bg-[#14476B]';
  }
}

function barTextClass(tone?: 'navy' | 'green' | 'amber' | 'red'): string {
  switch (tone) {
    case 'green':
      return 'text-emerald-800';
    case 'amber':
      return 'text-amber-800';
    case 'red':
      return 'text-red-700';
    default:
      return 'text-[#14476B]';
  }
}

export const ReportCharts: React.FC<ReportChartsProps> = ({ chart }) => {
  if (!chart || chart.points.length === 0) return null;

  // Hard cap <= 24 bars even if upstream passed extra points
  const points = chart.points.slice(0, 24);

  if (chart.kind === 'horizontal-bars') {
    const maxVal = Math.max(1, ...points.map((p) => p.value));
    return (
      <section className="border border-slate-200 rounded-md p-3.5 bg-white space-y-2.5 print-avoid-break">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-bold text-[#14476B]">{chart.title}</h4>
          {chart.granularityNote && (
            <span className="text-[11px] text-slate-500">{chart.granularityNote}</span>
          )}
        </div>

        <div className="space-y-2">
          {points.map((pt) => {
            const pct = Math.max(3, Math.min(100, Math.round((pt.value / maxVal) * 100)));
            return (
              <div
                key={pt.key}
                className="grid grid-cols-[120px_1fr_80px] items-center gap-3 text-xs"
              >
                <div className="font-semibold text-slate-800 truncate">{pt.label}</div>
                <div className="h-3 bg-slate-100 border border-slate-200 rounded-xs overflow-hidden">
                  <div
                    className={`h-full ${barBgClass(pt.colorTone || 'red')} rounded-xs`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <div className="text-left tabular-nums font-semibold text-slate-700">
                  {pt.value}
                  {pt.subLabel ? ` (${pt.subLabel})` : ''}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    );
  }

  const isTurnover = chart.kind === 'turnover-bars';
  const threshold = chart.thresholdPercent ?? 3;
  const rawMax = Math.max(1, ...points.map((p) => p.value));
  const scaleMax = isTurnover
    ? Math.max(5, Math.ceil(Math.max(rawMax, threshold) * 1.2))
    : rawMax;
  const thresholdBottomPct = isTurnover
    ? Math.max(0, Math.min(96, (threshold / scaleMax) * 100))
    : 0;

  return (
    <section className="border border-slate-200 rounded-md p-3.5 bg-white space-y-2.5 print-avoid-break">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-xs font-bold text-[#14476B]">{chart.title}</h4>
        {chart.granularityNote && (
          <span className="text-[11px] text-slate-500">{chart.granularityNote}</span>
        )}
      </div>

      <div className="relative h-36 pt-5 border-b border-slate-300 flex items-end">
        {isTurnover && (
          <div
            className="absolute left-0 right-0 border-t-2 border-dashed border-red-600 pointer-events-none z-10"
            style={{ bottom: `${thresholdBottomPct.toFixed(1)}%` }}
          >
            <span className="absolute left-1 -top-4 px-1 bg-white/90 text-[10px] font-bold text-red-700">
              {chart.thresholdLabel || 'حد التنبيه 3%'}
            </span>
          </div>
        )}

        <div className="w-full h-28 flex items-end gap-1.5">
          {points.map((pt) => {
            const heightPct =
              pt.value <= 0
                ? 2
                : Math.max(4, Math.min(100, Math.round((pt.value / scaleMax) * 100)));
            const tone =
              pt.colorTone ||
              (isTurnover
                ? pt.value < 1.5
                  ? 'green'
                  : pt.value <= 3
                    ? 'amber'
                    : 'red'
                : 'navy');

            return (
              <div
                key={pt.key}
                className="flex-1 min-w-0 h-full flex flex-col items-center justify-end"
                title={`${pt.label}: ${isTurnover ? `${pt.value}%` : pt.value}`}
              >
                <div
                  className={`text-[10px] font-bold tabular-nums mb-0.5 whitespace-nowrap ${barTextClass(
                    tone
                  )}`}
                >
                  {isTurnover ? `${pt.value}%` : pt.value}
                </div>
                <div className="w-full max-w-[26px] flex-1 flex items-end justify-center">
                  <div
                    className={`w-full rounded-t-xs ${barBgClass(tone)}`}
                    style={{ height: `${heightPct}%` }}
                  />
                </div>
                <div className="text-[10px] text-slate-600 tabular-nums mt-1 truncate max-w-full">
                  {pt.label}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
