"use client";

import { memo, useCallback, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from "recharts";
import {
  formatPeriodLabel,
  formatWatchTime,
  type AnalyticsGroupBy,
  type DonutItem,
} from "./analyticsShared";

export const DonutChart = memo(function DonutChart({
  items,
  total,
  viewsLabel,
}: {
  items: DonutItem[];
  total: number;
  viewsLabel: string;
}) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const chartItems = items.filter((item) => item.value > 0);
  const data = chartItems.length
    ? chartItems
    : [{ label: "No data", value: 1, color: "var(--background3)" }];
  const activeItem =
    activeIndex === null || !chartItems.length ? null : chartItems[activeIndex];
  const activePercentage =
    activeItem && total > 0 ? Math.round((activeItem.value / total) * 100) : 0;

  return (
    <div className="videoAnalyticsDonutLayout">
      <div className="videoAnalyticsDonut">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              nameKey="label"
              cx="50%"
              cy="50%"
              innerRadius="58%"
              outerRadius="92%"
              paddingAngle={chartItems.length > 1 ? 1.5 : 0}
              cornerRadius={chartItems.length > 1 ? 3 : 0}
              stroke="var(--background2)"
              strokeWidth={2}
              isAnimationActive
              animationDuration={500}
              onMouseEnter={(_, index) => setActiveIndex(index)}
              onMouseLeave={() => setActiveIndex(null)}
            >
              {data.map((item) => (
                <Cell
                  className="videoAnalyticsDonutSegment"
                  fill={item.color}
                  key={item.label}
                />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="videoAnalyticsDonutCenter">
          {activeItem ? (
            <>
              <small>{activeItem.label}</small>
              <strong>{activeItem.value}</strong>
              <span>
                {activePercentage}% · {viewsLabel}
              </span>
            </>
          ) : (
            <>
              <strong>{total}</strong>
              <span>{viewsLabel}</span>
            </>
          )}
        </div>
      </div>

      <div className="videoAnalyticsLegend">
        {items.map((item) => {
          const percentage = total > 0 ? Math.round((item.value / total) * 100) : 0;
          return (
            <div className="videoAnalyticsLegendItem" key={item.label}>
              <i style={{ backgroundColor: item.color }} />
              <span>
                <strong>{item.label}</strong>
                <small>
                  {item.value} · {percentage}%
                </small>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
});

export type TimeSeriesSeriesConfig = {
  key: string;
  label: string;
  stroke: string;
  yAxisId: "watchTime" | "counts";
  isWatchTime?: boolean;
};

function UnifiedTimeSeriesTooltip({
  active,
  payload,
  label,
  groupBy,
  locale,
  seriesByKey,
}: TooltipContentProps & {
  groupBy: AnalyticsGroupBy;
  locale: string;
  seriesByKey: Map<string, TimeSeriesSeriesConfig>;
}) {
  if (!active || !payload?.length) return null;

  return (
    <div className="videoAnalyticsLineTooltip">
      <span className="videoAnalyticsLineTooltipDate">
        {formatPeriodLabel(String(label ?? ""), groupBy, locale, true)}
      </span>
      {payload.map((entry) => {
        const key = String(entry.dataKey);
        const cfg = seriesByKey.get(key);
        const value = Number(entry.value ?? 0);
        return (
          <div className={`videoAnalyticsLineTooltipValue ${key}`} key={key}>
            <i aria-hidden="true" />
            <span>{cfg?.label ?? key}</span>
            <strong>
              {cfg?.isWatchTime
                ? formatWatchTime(value, true)
                : value.toLocaleString(locale)}
            </strong>
          </div>
        );
      })}
    </div>
  );
}

export const AnalyticsTimeSeriesChart = memo(function AnalyticsTimeSeriesChart({
  data,
  series,
  groupBy,
  locale,
}: {
  data: Array<Record<string, string | number | undefined>>;
  series: TimeSeriesSeriesConfig[];
  groupBy: AnalyticsGroupBy;
  locale: string;
}) {
  const hasWatchTime = series.some((s) => s.yAxisId === "watchTime");
  const hasCounts = series.some((s) => s.yAxisId === "counts");
  const seriesByKey = useMemo(
    () => new Map(series.map((s) => [s.key, s])),
    [series],
  );
  const renderTooltipContent = useCallback(
    (props: TooltipContentProps) => (
      <UnifiedTimeSeriesTooltip
        {...props}
        groupBy={groupBy}
        locale={locale}
        seriesByKey={seriesByKey}
      />
    ),
    [groupBy, locale, seriesByKey],
  );

  return (
    <div className="videoAnalyticsLineChart">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 12, right: 8, bottom: 4, left: 4 }}>
          <CartesianGrid
            yAxisId={hasWatchTime ? "watchTime" : "counts"}
            stroke="var(--border1)"
            strokeDasharray="4 4"
            vertical={false}
          />
          <XAxis
            dataKey="periodStart"
            tickFormatter={(value) => formatPeriodLabel(String(value), groupBy, locale)}
            tick={{ fill: "var(--text2)", fontSize: 13 }}
            tickLine={false}
            axisLine={{ stroke: "var(--border1)" }}
            minTickGap={28}
          />
          {hasWatchTime && (
            <YAxis
              yAxisId="watchTime"
              width={72}
              tickFormatter={(value) => formatWatchTime(Number(value))}
              tick={{ fill: "var(--text2)", fontSize: 13 }}
              tickLine={false}
              axisLine={false}
              allowDecimals={false}
            />
          )}
          {hasCounts && (
            <YAxis
              yAxisId="counts"
              orientation={hasWatchTime ? "right" : "left"}
              width={48}
              tickFormatter={(value) => Number(value).toLocaleString(locale)}
              tick={{ fill: "var(--text2)", fontSize: 13 }}
              tickLine={false}
              axisLine={false}
              allowDecimals={false}
            />
          )}
          <Tooltip
            isAnimationActive={false}
            cursor={{ stroke: "var(--border1)", strokeDasharray: "4 4" }}
            content={renderTooltipContent}
          />
          {series.map((item) => (
            <Line
              key={item.key}
              yAxisId={item.yAxisId}
              type="monotone"
              dataKey={item.key}
              name={item.label}
              stroke={item.stroke}
              strokeWidth={3}
              dot={
                data.length <= 20
                  ? {
                      r: 3,
                      fill: item.stroke,
                      stroke: "var(--background1)",
                      strokeWidth: 2,
                    }
                  : false
              }
              activeDot={{
                r: 5,
                fill: item.stroke,
                stroke: "var(--background1)",
                strokeWidth: 2,
              }}
              isAnimationActive
              animationDuration={500}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
});

export type CompletionBucketPoint = {
  bucket: string;
  viewers: number;
};

function CompletionBucketsTooltip({
  active,
  payload,
  label,
  locale,
  viewersLabel,
}: TooltipContentProps & {
  locale: string;
  viewersLabel: string;
}) {
  if (!active || !payload?.length) return null;

  return (
    <div className="videoAnalyticsLineTooltip">
      <span className="videoAnalyticsLineTooltipDate">{String(label ?? "")}</span>
      <div className="videoAnalyticsLineTooltipValue completionBuckets">
        <i aria-hidden="true" />
        <span>{viewersLabel}</span>
        <strong>{Number(payload[0]?.value ?? 0).toLocaleString(locale)}</strong>
      </div>
    </div>
  );
}

export const CompletionBucketsChart = memo(function CompletionBucketsChart({
  data,
  locale,
  viewersLabel,
}: {
  data: CompletionBucketPoint[];
  locale: string;
  viewersLabel: string;
}) {
  const maxVal = Math.max(1, ...data.map((point) => point.viewers));
  const tickStep = maxVal <= 5 ? 1 : Math.ceil(maxVal / 4);
  const axisMax = Math.ceil(maxVal / tickStep) * tickStep;
  const ticks = Array.from(
    { length: axisMax / tickStep + 1 },
    (_, index) => index * tickStep,
  );
  const renderTooltipContent = useCallback(
    (props: TooltipContentProps) => (
      <CompletionBucketsTooltip
        {...props}
        locale={locale}
        viewersLabel={viewersLabel}
      />
    ),
    [locale, viewersLabel],
  );

  return (
    <div className="videoAnalyticsLineChart videoAnalyticsCompletionChart">
      <div className="videoAnalyticsCompletionAxisLabels" aria-hidden="true">
        {ticks.map((tick) => (
          <span
            key={tick}
            style={{ bottom: `${(tick / (axisMax * 1.08)) * 100}%` }}
          >
            {tick.toLocaleString(locale)}
          </span>
        ))}
      </div>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 12, right: 12, bottom: 4, left: 4 }}>
          <CartesianGrid stroke="var(--border1)" strokeDasharray="4 4" vertical={false} />
          <XAxis
            dataKey="bucket"
            tick={{ fill: "var(--text2)", fontSize: 13 }}
            tickLine={false}
            axisLine={{ stroke: "var(--border1)" }}
          />
          <YAxis
            width={52}
            domain={[0, axisMax * 1.08]}
            ticks={ticks}
            interval={0}
            tickFormatter={(value) => Number(value).toLocaleString(locale)}
            tick={false}
            tickLine={false}
            axisLine={false}
            allowDecimals={false}
            allowDataOverflow
          />
          <Tooltip
            isAnimationActive={false}
            cursor={{ fill: "var(--background2)" }}
            content={renderTooltipContent}
          />
          <Bar
            dataKey="viewers"
            name={viewersLabel}
            fill="var(--analyticsCompletionBuckets)"
            radius={[8, 8, 0, 0]}
            maxBarSize={90}
            isAnimationActive
            animationDuration={500}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
});
