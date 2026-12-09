"use client";

import { memo, type ReactNode } from "react";
import { Link } from "react-router";
import DefaultThumbnail from "../../../assets/DefaultThumbnail.webp";

export type RankedMediaItem = {
  id: string;
  title: string;
  description: ReactNode;
  thumbnailUrl: string;
  durationBadge?: string;
  lockedBanner?: boolean;
  thumbnailOverlay?: ReactNode;
  meta: string[];
  actionTo: string;
  actionLabel: string;
  actionAriaLabel: string;
  actionIcon: ReactNode;
  cardClassName?: string;
};

type AnalyticsRankedMediaListProps = {
  title: string;
  description: string;
  loadingLabel: string;
  errorLabel: string;
  emptyLabel: string;
  isLoading: boolean;
  isError: boolean;
  items: RankedMediaItem[];
  skeletonCount?: number;
};

export const AnalyticsRankedMediaList = memo(function AnalyticsRankedMediaList({
  title,
  description,
  loadingLabel,
  errorLabel,
  emptyLabel,
  isLoading,
  isError,
  items,
  skeletonCount = 3,
}: AnalyticsRankedMediaListProps) {
  return (
    <section className="channelAnalyticsBestVideos">
      <h2>{title}</h2>
      <p className="videoAnalyticsSectionDescription">{description}</p>

      {isLoading ? (
        <div className="channelAnalyticsBestVideoList" aria-label={loadingLabel}>
          {Array.from({ length: skeletonCount }, (_, index) => (
            <div className="channelAnalyticsBestVideo loading" key={index} />
          ))}
        </div>
      ) : isError ? (
        <p className="videoAnalyticsOverviewError">{errorLabel}</p>
      ) : !items.length ? (
        <p className="videoAnalyticsGraphEmpty">{emptyLabel}</p>
      ) : (
        <div className="channelAnalyticsBestVideoList">
          {items.map((item, index) => (
            <article
              className={`channelAnalyticsBestVideo${item.cardClassName ? ` ${item.cardClassName}` : ""}`}
              key={item.id}
            >
              <span className="channelAnalyticsBestVideoRank" aria-label={`${index + 1}`}>
                {index + 1}
              </span>
              <div
                className="channelAnalyticsBestVideoThumbnail"
                data-locked-banner={item.lockedBanner || undefined}
              >
                {item.thumbnailOverlay}
                <img
                  src={item.thumbnailUrl || DefaultThumbnail}
                  alt={item.title}
                  loading="lazy"
                  decoding="async"
                  onError={(event) => {
                    event.currentTarget.src = DefaultThumbnail;
                  }}
                />
                {item.durationBadge != null && <span>{item.durationBadge}</span>}
              </div>
              <div className="channelAnalyticsBestVideoInfo">
                <h3>{item.title}</h3>
                <p className="channelAnalyticsBestVideoDescription">{item.description}</p>
                <div className="channelAnalyticsBestVideoMeta">
                  {item.meta.map((entry, metaIdx) => (
                    <span key={metaIdx}>{entry}</span>
                  ))}
                </div>
              </div>
              <Link
                className="channelAnalyticsBestVideoAction"
                to={item.actionTo}
                aria-label={item.actionAriaLabel}
              >
                {item.actionIcon}
                <span>{item.actionLabel}</span>
              </Link>
            </article>
          ))}
        </div>
      )}
    </section>
  );
});
