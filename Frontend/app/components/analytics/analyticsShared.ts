"use client";

import { useCallback, useMemo, useState } from "react";

export type AnalyticsRange = "last7" | "last30" | "last90" | "last365" | "all" | "custom";
export type AnalyticsGroupBy = "day" | "week" | "month";

export type DonutItem = {
  label: string;
  value: number;
  color: string;
};

export type DeviceSplitData = {
  totalViews: number;
  desktop: number;
  phone: number;
  tablet: number;
  other: number;
};

export type OperatingSystemSplitData = {
  totalViews: number;
  windows: number;
  macOS: number;
  android: number;
  iOS: number;
  linux: number;
  other: number;
};

export type AnalyticsOverviewCardItem = {
  label: string;
  value: string | number;
  description: string;
};

export const ANALYTICS_CHART_COLORS = [
  "var(--analyticsChart1)",
  "var(--analyticsChart2)",
  "var(--analyticsChart3)",
  "var(--analyticsChart4)",
  "var(--analyticsChart5)",
  "var(--analyticsChart6)",
] as const;

export function getDateRange(
  range: AnalyticsRange,
  customFromDate: string,
  customToDate: string,
): string {
  if (range === "all") return "";

  let fromDate: Date;
  let toDate: Date;

  if (range === "custom") {
    fromDate = new Date(`${customFromDate}T00:00:00.000Z`);
    toDate = new Date(`${customToDate}T23:59:59.999Z`);
  } else {
    const days = Number(range.replace("last", ""));
    toDate = new Date();
    fromDate = new Date(toDate);
    fromDate.setUTCDate(fromDate.getUTCDate() - days);
    fromDate.setUTCHours(0, 0, 0, 0);
    toDate.setUTCHours(23, 59, 59, 999);
  }

  const params = new URLSearchParams({
    fromDate: fromDate.toISOString(),
    toDate: toDate.toISOString(),
  });

  return `?${params.toString()}`;
}

export function getGroupedDateRange(
  range: AnalyticsRange,
  groupBy: AnalyticsGroupBy,
  customFromDate: string,
  customToDate: string,
): string {
  const params = new URLSearchParams(
    getDateRange(range, customFromDate, customToDate).replace(/^\?/, ""),
  );
  params.set("groupBy", groupBy);
  return `?${params.toString()}`;
}

export function useAnalyticsDateRange(defaultRange: AnalyticsRange = "last30") {
  const [range, setRange] = useState<AnalyticsRange>(defaultRange);
  const [groupBy, setGroupBy] = useState<AnalyticsGroupBy>("day");
  const [customFromDate, setCustomFromDate] = useState(() => {
    const date = new Date();
    date.setUTCDate(date.getUTCDate() - 30);
    return date.toISOString().slice(0, 10);
  });
  const [customToDate, setCustomToDate] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );

  const handleCustomFromChange = useCallback((value: string) => {
    setCustomFromDate(value);
    setCustomToDate((current) => (value > current ? value : current));
  }, []);

  const handleCustomToChange = useCallback((value: string) => {
    setCustomToDate(value);
    setCustomFromDate((current) => (value < current ? value : current));
  }, []);

  const dateRangeQuery = useMemo(
    () => getDateRange(range, customFromDate, customToDate),
    [customFromDate, customToDate, range],
  );

  const groupedDateRangeQuery = useMemo(
    () => getGroupedDateRange(range, groupBy, customFromDate, customToDate),
    [customFromDate, customToDate, groupBy, range],
  );

  return {
    range,
    setRange,
    groupBy,
    setGroupBy,
    customFromDate,
    customToDate,
    handleCustomFromChange,
    handleCustomToChange,
    dateRangeQuery,
    groupedDateRangeQuery,
  };
}

export function buildDeviceDonutItems(
  deviceSplit: DeviceSplitData | undefined,
  labels: {
    desktop: string;
    phone: string;
    tablet: string;
    other: string;
  },
): DonutItem[] {
  if (!deviceSplit) return [];
  return [
    { label: labels.desktop, value: deviceSplit.desktop, color: ANALYTICS_CHART_COLORS[0] },
    { label: labels.phone, value: deviceSplit.phone, color: ANALYTICS_CHART_COLORS[1] },
    { label: labels.tablet, value: deviceSplit.tablet, color: ANALYTICS_CHART_COLORS[2] },
    { label: labels.other, value: deviceSplit.other, color: ANALYTICS_CHART_COLORS[3] },
  ];
}

export function buildOsDonutItems(
  operatingSystemSplit: OperatingSystemSplitData | undefined,
  otherLabel: string,
): DonutItem[] {
  if (!operatingSystemSplit) return [];
  return [
    { label: "Windows", value: operatingSystemSplit.windows, color: ANALYTICS_CHART_COLORS[0] },
    { label: "macOS", value: operatingSystemSplit.macOS, color: ANALYTICS_CHART_COLORS[1] },
    { label: "Android", value: operatingSystemSplit.android, color: ANALYTICS_CHART_COLORS[2] },
    { label: "iOS", value: operatingSystemSplit.iOS, color: ANALYTICS_CHART_COLORS[3] },
    { label: "Linux", value: operatingSystemSplit.linux, color: ANALYTICS_CHART_COLORS[4] },
    { label: otherLabel, value: operatingSystemSplit.other, color: ANALYTICS_CHART_COLORS[5] },
  ];
}

export function formatWatchTime(totalSeconds: number, alwaysShowHours = false): string {
  const safeSeconds = Math.max(0, Math.floor(totalSeconds || 0));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const seconds = safeSeconds % 60;

  if (hours > 0 || alwaysShowHours) {
    return `${hours.toString().padStart(2, "0")}:${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;
  }

  return `${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;
}

const periodFormatters = new Map<string, Intl.DateTimeFormat>();

function getPeriodFormatter(locale: string, key: "detailed" | "month" | "day"): Intl.DateTimeFormat {
  const cacheKey = `${locale}:${key}`;
  let formatter = periodFormatters.get(cacheKey);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(
      locale,
      key === "detailed"
        ? { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }
        : key === "month"
          ? { month: "short", year: "2-digit", timeZone: "UTC" }
          : { day: "numeric", month: "short", timeZone: "UTC" },
    );
    periodFormatters.set(cacheKey, formatter);
  }
  return formatter;
}

export function formatPeriodLabel(
  periodStart: string,
  groupBy: AnalyticsGroupBy,
  locale: string,
  detailed = false,
): string {
  const date = new Date(periodStart);
  if (Number.isNaN(date.getTime())) return periodStart;

  if (detailed) {
    return getPeriodFormatter(locale, "detailed").format(date);
  }

  return getPeriodFormatter(locale, groupBy === "month" ? "month" : "day").format(date);
}
