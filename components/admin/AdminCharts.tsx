import React from "react";
import type { DailySeriesPoint } from "../../types/admin";

interface DualBarChartProps {
  title: string;
  subtitle: string;
  data: DailySeriesPoint[];
  primaryLabel: string;
  secondaryLabel?: string;
  primaryColor?: string;
  secondaryColor?: string;
  unitSuffix?: string;
}

export const AdminBarChart: React.FC<DualBarChartProps> = ({
  title,
  subtitle,
  data,
  primaryLabel,
  secondaryLabel,
  primaryColor = "#0F172A",
  secondaryColor = "#EAB308",
  unitSuffix = "",
}) => {
  const maxVal = Math.max(
    1,
    ...data.map((d) => Math.max(d.value, d.secondaryValue || 0)),
  );

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-6 text-slate-900">
      <div className="flex flex-wrap items-start justify-between gap-4 mb-5">
        <div>
          <h3 className="text-base font-bold text-slate-900 tracking-tight">{title}</h3>
          <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
        </div>
        <div className="flex items-center gap-4 text-xs text-slate-600 font-medium">
          <span className="flex items-center gap-1.5">
            <span
              className="w-2.5 h-2.5 rounded-sm inline-block"
              style={{ backgroundColor: primaryColor }}
            />
            {primaryLabel}
          </span>
          {secondaryLabel && (
            <span className="flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-sm inline-block"
                style={{ backgroundColor: secondaryColor }}
              />
              {secondaryLabel}
            </span>
          )}
        </div>
      </div>

      <div className="h-48 flex items-end gap-2 sm:gap-3 pt-4 border-b border-slate-200 pb-2">
        {data.map((point) => {
          const h1 = Math.max(4, Math.round((point.value / maxVal) * 100));
          const h2 =
            point.secondaryValue !== undefined
              ? Math.max(4, Math.round((point.secondaryValue / maxVal) * 100))
              : null;

          return (
            <div
              key={point.label}
              className="flex-1 flex flex-col items-center justify-end h-full group relative"
            >
              <div className="opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none absolute -top-7 bg-slate-900 text-white text-[11px] font-mono tabular-nums px-2 py-0.5 rounded whitespace-nowrap z-10 shadow-sm">
                {point.value.toLocaleString()}
                {unitSuffix}
                {point.secondaryValue !== undefined
                  ? ` / ${point.secondaryValue.toLocaleString()}${unitSuffix}`
                  : ""}
              </div>

              <div className="w-full h-full flex items-end justify-center gap-1 px-1">
                <div
                  className="flex-1 max-w-[20px] rounded-t transition-all duration-200"
                  style={{
                    height: `${h1}%`,
                    backgroundColor: primaryColor,
                  }}
                />
                {h2 !== null && (
                  <div
                    className="flex-1 max-w-[20px] rounded-t transition-all duration-200"
                    style={{
                      height: `${h2}%`,
                      backgroundColor: secondaryColor,
                    }}
                  />
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex items-center gap-2 sm:gap-3 pt-2">
        {data.map((point) => (
          <div
            key={point.label}
            className="flex-1 text-center text-[11px] font-mono tabular-nums text-slate-500"
          >
            {point.label}
          </div>
        ))}
      </div>
    </div>
  );
};

interface PaginationBarProps {
  page: number;
  totalPages: number;
  total: number;
  pageSize: number;
  onPageChange: (nextPage: number) => void;
}

export const PaginationBar: React.FC<PaginationBarProps> = ({
  page,
  totalPages,
  total,
  pageSize,
  onPageChange,
}) => {
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-t border-slate-200 bg-slate-50/70 rounded-b-2xl">
      <p className="text-xs text-slate-600 tabular-nums">
        Showing <span className="font-semibold text-slate-900">{from}</span>–
        <span className="font-semibold text-slate-900">{to}</span> of{" "}
        <span className="font-semibold text-slate-900">{total}</span> records
      </p>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onPageChange(page - 1)}
          disabled={page <= 1}
          className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          Previous
        </button>
        <span className="text-xs font-mono tabular-nums text-slate-600 px-2">
          {page} / {totalPages}
        </span>
        <button
          type="button"
          onClick={() => onPageChange(page + 1)}
          disabled={page >= totalPages}
          className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          Next
        </button>
      </div>
    </div>
  );
};

export const StatusLabel: React.FC<{
  tone: "success" | "warning" | "danger" | "neutral";
  label: string;
}> = ({ tone, label }) => {
  const colorClass =
    tone === "success"
      ? "text-emerald-700"
      : tone === "warning"
        ? "text-amber-700"
        : tone === "danger"
          ? "text-red-700"
          : "text-slate-600";

  return (
    <span className={`text-xs font-semibold capitalize ${colorClass}`}>
      {label}
    </span>
  );
};
