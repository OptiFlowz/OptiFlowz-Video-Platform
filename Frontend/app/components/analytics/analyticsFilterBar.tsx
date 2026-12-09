"use client";

import { memo, useMemo } from "react";
import CustomSelect from "~/components/customSelect/customSelect";
import { FilterSVG } from "~/constants";
import { useI18n } from "~/i18n";
import type { AnalyticsGroupBy, AnalyticsRange } from "./analyticsShared";

type AnalyticsFilterBarProps = {
  range: AnalyticsRange;
  onRangeChange: (range: AnalyticsRange) => void;
  groupBy: AnalyticsGroupBy;
  onGroupByChange: (groupBy: AnalyticsGroupBy) => void;
  customFromDate: string;
  customToDate: string;
  onCustomFromChange: (value: string) => void;
  onCustomToChange: (value: string) => void;
};

export const AnalyticsFilterBar = memo(function AnalyticsFilterBar({
  range,
  onRangeChange,
  groupBy,
  onGroupByChange,
  customFromDate,
  customToDate,
  onCustomFromChange,
  onCustomToChange,
}: AnalyticsFilterBarProps) {
  const { t } = useI18n();

  const rangeOptions = useMemo(
    () => [
      { value: "last7", label: t("analyticsLast7Days") },
      { value: "last30", label: t("analyticsLast30Days") },
      { value: "last90", label: t("analyticsLast90Days") },
      { value: "last365", label: t("analyticsLast365Days") },
      { value: "all", label: t("analyticsAllTime") },
      { value: "custom", label: t("analyticsCustom") },
    ],
    [t],
  );

  const groupByOptions = useMemo(
    () => [
      { value: "day", label: t("analyticsDay") },
      { value: "week", label: t("analyticsWeek") },
      { value: "month", label: t("analyticsMonth") },
    ],
    [t],
  );

  return (
    <div className="videoAnalyticsFilters" aria-label={t("videoAnalyticsFilters")}>
      <div className="videoAnalyticsSelect">
        <CustomSelect
          leadingContent={FilterSVG}
          value={range}
          onChange={(value) => onRangeChange(value as AnalyticsRange)}
          ariaLabel={t("analyticsRange")}
          options={rangeOptions}
        />
      </div>
      {range === "custom" && (
        <>
          <label className="videoAnalyticsDateField">
            <span>{t("analyticsFrom")}</span>
            <input
              type="date"
              value={customFromDate}
              max={customToDate}
              onChange={(event) => {
                const value = event.target.value;
                if (!value) return;
                onCustomFromChange(value);
              }}
            />
          </label>
          <label className="videoAnalyticsDateField">
            <span>{t("analyticsTo")}</span>
            <input
              type="date"
              value={customToDate}
              min={customFromDate}
              onChange={(event) => {
                const value = event.target.value;
                if (!value) return;
                onCustomToChange(value);
              }}
            />
          </label>
        </>
      )}
      <div className="videoAnalyticsSelect">
        <CustomSelect
          leadingContent={FilterSVG}
          value={groupBy}
          onChange={(value) => onGroupByChange(value as AnalyticsGroupBy)}
          ariaLabel={t("analyticsGroupBy")}
          options={groupByOptions}
        />
      </div>
    </div>
  );
});
