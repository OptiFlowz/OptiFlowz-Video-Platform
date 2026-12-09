"use client";

import { lazy, memo, Suspense } from "react";
import { useI18n } from "~/i18n";
import type { AnalyticsGroupBy, DonutItem } from "./analyticsShared";
import type {
  CompletionBucketPoint,
  TimeSeriesSeriesConfig,
} from "./analyticsCharts";

const LazyDonutChart = lazy(() =>
  import("./analyticsCharts").then((m) => ({ default: m.DonutChart })),
);
const LazyTimeSeriesChart = lazy(() =>
  import("./analyticsCharts").then((m) => ({ default: m.AnalyticsTimeSeriesChart })),
);
const LazyCompletionBucketsChart = lazy(() =>
  import("./analyticsCharts").then((m) => ({ default: m.CompletionBucketsChart })),
);

export const LazyAnalyticsTimeSeries = memo(function LazyAnalyticsTimeSeries({
  data,
  series,
  groupBy,
  locale,
  loadingLabel,
}: {
  data: Array<Record<string, string | number | undefined>>;
  series: TimeSeriesSeriesConfig[];
  groupBy: AnalyticsGroupBy;
  locale: string;
  loadingLabel: string;
}) {
  return (
    <Suspense
      fallback={
        <div className="videoAnalyticsLineChart loading" aria-label={loadingLabel} />
      }
    >
      <LazyTimeSeriesChart
        data={data}
        series={series}
        groupBy={groupBy}
        locale={locale}
      />
    </Suspense>
  );
});

export const LazyCompletionBuckets = memo(function LazyCompletionBuckets({
  data,
  locale,
  viewersLabel,
  loadingLabel,
}: {
  data: CompletionBucketPoint[];
  locale: string;
  viewersLabel: string;
  loadingLabel: string;
}) {
  return (
    <Suspense
      fallback={
        <div className="videoAnalyticsLineChart loading" aria-label={loadingLabel} />
      }
    >
      <LazyCompletionBucketsChart
        data={data}
        locale={locale}
        viewersLabel={viewersLabel}
      />
    </Suspense>
  );
});

export const AnalyticsAudienceSection = memo(function AnalyticsAudienceSection({
  description,
  isLoading,
  isError,
  deviceItems,
  deviceTotal,
  operatingSystemItems,
  operatingSystemTotal,
  hasData,
}: {
  description: string;
  isLoading: boolean;
  isError: boolean;
  deviceItems: DonutItem[];
  deviceTotal: number;
  operatingSystemItems: DonutItem[];
  operatingSystemTotal: number;
  hasData: boolean;
}) {
  const { t } = useI18n();

  return (
    <section className="videoAnalyticsAudience">
      <h2>{t("videoAnalyticsAudienceBreakdown")}</h2>
      <p className="videoAnalyticsSectionDescription">{description}</p>

      {isLoading ? (
        <div
          className="videoAnalyticsAudienceGrid"
          aria-label={t("videoAnalyticsAudienceLoading")}
        >
          <div className="videoAnalyticsChartCard loading" />
          <div className="videoAnalyticsChartCard loading" />
        </div>
      ) : isError || !hasData ? (
        <p className="videoAnalyticsOverviewError">{t("videoAnalyticsAudienceFailed")}</p>
      ) : (
        <Suspense
          fallback={
            <div
              className="videoAnalyticsAudienceGrid"
              aria-label={t("videoAnalyticsAudienceLoading")}
            >
              <div className="videoAnalyticsChartCard loading" />
              <div className="videoAnalyticsChartCard loading" />
            </div>
          }
        >
          <div className="videoAnalyticsAudienceGrid">
            <article className="videoAnalyticsChartCard">
              <h3>{t("videoAnalyticsDeviceSplit")}</h3>
              <LazyDonutChart
                items={deviceItems}
                total={deviceTotal}
                viewsLabel={t("videoAnalyticsViews")}
              />
            </article>
            <article className="videoAnalyticsChartCard">
              <h3>{t("videoAnalyticsOperatingSystems")}</h3>
              <LazyDonutChart
                items={operatingSystemItems}
                total={operatingSystemTotal}
                viewsLabel={t("videoAnalyticsViews")}
              />
            </article>
          </div>
        </Suspense>
      )}
    </section>
  );
});
