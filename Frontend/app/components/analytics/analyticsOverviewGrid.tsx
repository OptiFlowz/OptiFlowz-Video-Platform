"use client";

import { memo } from "react";
import type { AnalyticsOverviewCardItem } from "./analyticsShared";

type AnalyticsOverviewGridProps = {
  title: string;
  description: string;
  loadingLabel: string;
  errorLabel: string;
  isLoading: boolean;
  isError: boolean;
  skeletonCount: number;
  cards: AnalyticsOverviewCardItem[];
};

export const AnalyticsOverviewGrid = memo(function AnalyticsOverviewGrid({
  title,
  description,
  loadingLabel,
  errorLabel,
  isLoading,
  isError,
  skeletonCount,
  cards,
}: AnalyticsOverviewGridProps) {
  return (
    <section className="videoAnalyticsOverview">
      <h2>{title}</h2>
      <p className="videoAnalyticsSectionDescription">{description}</p>

      {isLoading ? (
        <div className="videoAnalyticsOverviewGrid" aria-label={loadingLabel}>
          {Array.from({ length: skeletonCount }, (_, index) => (
            <div className="videoAnalyticsOverviewCard loading" key={index} />
          ))}
        </div>
      ) : isError || !cards.length ? (
        <p className="videoAnalyticsOverviewError">{errorLabel}</p>
      ) : (
        <div className="videoAnalyticsOverviewGrid">
          {cards.map((card) => (
            <article className="videoAnalyticsOverviewCard" key={card.label}>
              <h3>{card.label}</h3>
              <strong>{card.value}</strong>
              <p>{card.description}</p>
            </article>
          ))}
        </div>
      )}
    </section>
  );
});
