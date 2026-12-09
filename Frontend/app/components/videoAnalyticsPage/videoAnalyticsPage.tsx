"use client";

import "~/styles/analytics.css";
import { getVideoThumbnail } from "~/components/shared/videoMedia";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router";
import { fetchFn } from "~/API";
import { AnalyticsSVG } from "~/constants";
import {
  formatDate,
  formatDescription,
  formatDuration,
  formatViews,
  getToken,
} from "~/functions";
import { useI18n } from "~/i18n";
import type { fetchVideo, VideoT } from "~/types";
import Sidebar from "~/components/myVideosPage/sidebar/sidebar";
import DefaultThumbnail from "../../../assets/DefaultThumbnail.webp";
import GeographicBreakdownSection, {
  type GeographicBreakdown,
} from "../analytics/geographicBreakdown";
import {
  buildDeviceDonutItems,
  buildOsDonutItems,
  formatWatchTime,
  useAnalyticsDateRange,
  type AnalyticsOverviewCardItem,
  type DeviceSplitData,
  type DonutItem,
  type OperatingSystemSplitData,
} from "../analytics/analyticsShared";
import { EngagementMeter } from "../analytics/engagementMeter";
import { AnalyticsFilterBar } from "../analytics/analyticsFilterBar";
import { AnalyticsOverviewGrid } from "../analytics/analyticsOverviewGrid";
import {
  AnalyticsRankedMediaList,
  type RankedMediaItem,
} from "../analytics/analyticsRankedMediaList";
import {
  AnalyticsAudienceSection,
  LazyAnalyticsTimeSeries,
  LazyCompletionBuckets,
} from "../analytics/analyticsChartSections";
import type {
  CompletionBucketPoint,
  TimeSeriesSeriesConfig,
} from "../analytics/analyticsCharts";

type TimeSeriesMetric = "watchTime" | "views";

type VideoOverviewResponse = {
  success: boolean;
  overview: {
    totalViews: number;
    firstTimeViews: number;
    totalWatchTime: number;
    totalLikes: number;
    totalDislikes: number;
    totalComments: number;
    avgWatchTimePerViewer: number;
  };
};

type ChannelOverviewResponse = {
  success: boolean;
  channelOverview: VideoOverviewResponse["overview"];
};

type ChannelEngagementResponse = {
  success: boolean;
  averageEngagementPerVideo: number;
};

type DeviceSplitResponse = {
  success: boolean;
  deviceSplit: DeviceSplitData;
};

type ChannelDeviceSplitResponse = {
  success: boolean;
  channelDeviceSplit: DeviceSplitData;
};

type OperatingSystemSplitResponse = {
  success: boolean;
  operatingSystemSplit: OperatingSystemSplitData;
};

type ChannelOperatingSystemSplitResponse = {
  success: boolean;
  channelOperatingSystemSplit: OperatingSystemSplitData;
};

type GeographicBreakdownResponse = {
  success: boolean;
  geographicBreakdown: GeographicBreakdown;
};

type ChannelGeographicBreakdownResponse = {
  success: boolean;
  channelGeographicBreakdown: GeographicBreakdown;
};

type ViewsOverTimeResponse = {
  success: boolean;
  viewsOverTime: Array<{ periodStart: string; views: number }>;
};

type ChannelViewsOverTimeResponse = {
  success: boolean;
  channelViewsOverTime: ViewsOverTimeResponse["viewsOverTime"];
};

type WatchTimeOverTimeResponse = {
  success: boolean;
  watchTimeOverTime: Array<{ periodStart: string; watchTime: number }>;
};

type ChannelWatchTimeOverTimeResponse = {
  success: boolean;
  channelWatchTimeOverTime: WatchTimeOverTimeResponse["watchTimeOverTime"];
};

type CompletionBucketsResponse = {
  success: boolean;
  completionBuckets: {
    "<25%": number;
    "25-50%": number;
    "50-75%": number;
    "75-95%": number;
    ">95%": number;
  };
};

type TimeSeriesPoint = {
  periodStart: string;
  watchTime?: number;
  views?: number;
};

function VideoAnalyticsPage({ mode = "video" }: { mode?: "video" | "channel" }) {
  const { locale, t } = useI18n();
  const [searchParams] = useSearchParams();
  const videoId = searchParams.get("video");
  const isChannel = mode === "channel";
  const analyticsScope = isChannel ? "channel" : videoId;
  const analyticsBaseRoute = isChannel
    ? "api/analytics/channel"
    : `api/analytics/${videoId}`;
  const headers = useRef(new Headers());
  const [token, setToken] = useState("");
  const {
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
  } = useAnalyticsDateRange("last7");
  const [activeTimeSeries, setActiveTimeSeries] = useState<Record<TimeSeriesMetric, boolean>>({
    watchTime: true,
    views: true,
  });
  const [isCompletionBucketsActive, setIsCompletionBucketsActive] = useState(true);

  useLayoutEffect(() => {
    const userToken = getToken();
    if (!userToken) return;

    headers.current.set("Content-Type", "application/json");
    headers.current.set("Authorization", `Bearer ${userToken}`);
    setToken(userToken);
  }, []);

  const { data: video, isLoading, isError } = useQuery<VideoT | null>({
    queryKey: ["video-analytics", videoId],
    queryFn: () =>
      fetchFn<VideoT>({
        route: `api/videos/${videoId}`,
        options: { method: "GET", headers: headers.current },
      }),
    enabled: !!token && !!videoId && !isChannel,
    refetchOnWindowFocus: false,
  });

  const hasRecording = !!video;

  const {
    data: overviewData,
    isLoading: isOverviewLoading,
    isError: isOverviewError,
  } = useQuery<VideoOverviewResponse>({
    queryKey: ["analytics-overview", analyticsScope, range, dateRangeQuery],
    queryFn: async () => {
      if (isChannel) {
        const response = await fetchFn<ChannelOverviewResponse>({
          route: `${analyticsBaseRoute}/overview${dateRangeQuery}`,
          options: { method: "GET", headers: headers.current },
        });
        return { success: response.success, overview: response.channelOverview };
      }
      return fetchFn<VideoOverviewResponse>({
        route: `${analyticsBaseRoute}/overview${dateRangeQuery}`,
        options: { method: "GET", headers: headers.current },
      });
    },
    enabled: !!token && (isChannel || !!videoId),
    refetchOnWindowFocus: false,
  });
  const overview = overviewData?.overview;

  const {
    data: channelEngagementData,
    isLoading: isChannelEngagementLoading,
    isError: isChannelEngagementError,
  } = useQuery<ChannelEngagementResponse>({
    queryKey: ["channel-analytics-average-engagement", range, dateRangeQuery],
    queryFn: () =>
      fetchFn<ChannelEngagementResponse>({
        route: `${analyticsBaseRoute}/average-engagement-per-video${dateRangeQuery}`,
        options: { method: "GET", headers: headers.current },
      }),
    enabled: !!token && isChannel,
    refetchOnWindowFocus: false,
  });

  const videoEngagement =
    !isChannel &&
    overview &&
    video &&
    overview.totalViews > 0 &&
    video.duration_seconds > 0
      ? overview.totalWatchTime / (overview.totalViews * video.duration_seconds)
      : 0;
  const engagementValue = isChannel
    ? channelEngagementData?.averageEngagementPerVideo ?? 0
    : videoEngagement;
  const engagementPercentage = Math.min(100, Math.max(0, engagementValue * 100));
  const isEngagementLoading = isChannel
    ? isChannelEngagementLoading
    : isOverviewLoading || isLoading;
  const isEngagementError = isChannel
    ? isChannelEngagementError
    : isOverviewError || isError;
  const hasEngagementData = isChannel ? !!channelEngagementData : !!overview && !!video;

  const {
    data: bestPerformingVideosData,
    isLoading: isBestPerformingVideosLoading,
    isError: isBestPerformingVideosError,
  } = useQuery<fetchVideo>({
    queryKey: ["channel-analytics-best-performing-videos", "view-count-desc"],
    queryFn: () =>
      fetchFn<fetchVideo>({
        route: "api/video-moderation/my/videos?page=1&limit=3&sort_by=view_count&sort_dir=desc",
        options: { method: "GET", headers: headers.current },
      }),
    enabled: !!token && isChannel,
    staleTime: 30 * 1000,
    refetchOnWindowFocus: false,
  });

  const bestVideoItems = useMemo<RankedMediaItem[]>(
    () =>
      [...(bestPerformingVideosData?.videos ?? [])]
        .sort((a, b) => (b.view_count ?? 0) - (a.view_count ?? 0))
        .slice(0, 3)
        .map((bestVideo) => ({
          id: bestVideo.id,
          title: bestVideo.title,
          description: formatDescription(bestVideo.description || t("adminNoDescription")),
          thumbnailUrl: getVideoThumbnail(bestVideo) || DefaultThumbnail,
          durationBadge: formatDuration(bestVideo.duration_seconds),
          meta: [
            formatViews(bestVideo.view_count),
            formatDate(bestVideo.published_at || bestVideo.created_at),
          ],
          actionTo: `/video-analytics?video=${bestVideo.id}`,
          actionLabel: t("channelAnalyticsViewAnalytics"),
          actionAriaLabel: `${t("channelAnalyticsViewAnalytics")}: ${bestVideo.title}`,
          actionIcon: AnalyticsSVG,
        })),
    [bestPerformingVideosData, t],
  );

  const overviewCards = useMemo<AnalyticsOverviewCardItem[]>(() => {
    if (!overview) return [];
    return [
      {
        label: t("videoAnalyticsTotalViews"),
        value: overview.totalViews,
        description: t(isChannel ? "channelAnalyticsTotalViewsHelp" : "videoAnalyticsTotalViewsHelp"),
      },
      {
        label: t("videoAnalyticsFirstTimeViews"),
        value: overview.firstTimeViews,
        description: t(isChannel ? "channelAnalyticsFirstTimeViewsHelp" : "videoAnalyticsFirstTimeViewsHelp"),
      },
      {
        label: t("videoAnalyticsWatchTime"),
        value: formatWatchTime(overview.totalWatchTime, true),
        description: t(isChannel ? "channelAnalyticsWatchTimeHelp" : "videoAnalyticsWatchTimeHelp"),
      },
      {
        label: t("videoAnalyticsTotalLikes"),
        value: overview.totalLikes,
        description: t(isChannel ? "channelAnalyticsTotalLikesHelp" : "videoAnalyticsTotalLikesHelp"),
      },
      {
        label: t("videoAnalyticsTotalDislikes"),
        value: overview.totalDislikes,
        description: t(isChannel ? "channelAnalyticsTotalDislikesHelp" : "videoAnalyticsTotalDislikesHelp"),
      },
      {
        label: t("videoAnalyticsAverageWatchTime"),
        value: formatWatchTime(overview.avgWatchTimePerViewer),
        description: t("videoAnalyticsAverageWatchTimeHelp"),
      },
      {
        label: t("videoAnalyticsTotalComments"),
        value: overview.totalComments,
        description: t(isChannel ? "channelAnalyticsTotalCommentsHelp" : "videoAnalyticsTotalCommentsHelp"),
      },
    ];
  }, [isChannel, overview, t]);

  const {
    data: viewsOverTimeData,
    isLoading: isViewsOverTimeLoading,
    isError: isViewsOverTimeError,
  } = useQuery<ViewsOverTimeResponse>({
    queryKey: ["analytics-views-over-time", analyticsScope, range, groupBy, groupedDateRangeQuery],
    queryFn: async () => {
      if (isChannel) {
        const response = await fetchFn<ChannelViewsOverTimeResponse>({
          route: `${analyticsBaseRoute}/views-over-time${groupedDateRangeQuery}`,
          options: { method: "GET", headers: headers.current },
        });
        return { success: response.success, viewsOverTime: response.channelViewsOverTime };
      }
      return fetchFn<ViewsOverTimeResponse>({
        route: `${analyticsBaseRoute}/views-over-time${groupedDateRangeQuery}`,
        options: { method: "GET", headers: headers.current },
      });
    },
    enabled: !!token && (isChannel || !!videoId),
    refetchOnWindowFocus: false,
  });

  const {
    data: watchTimeOverTimeData,
    isLoading: isWatchTimeOverTimeLoading,
    isError: isWatchTimeOverTimeError,
  } = useQuery<WatchTimeOverTimeResponse>({
    queryKey: ["analytics-watch-time-over-time", analyticsScope, range, groupBy, groupedDateRangeQuery],
    queryFn: async () => {
      if (isChannel) {
        const response = await fetchFn<ChannelWatchTimeOverTimeResponse>({
          route: `${analyticsBaseRoute}/watch-time-over-time${groupedDateRangeQuery}`,
          options: { method: "GET", headers: headers.current },
        });
        return { success: response.success, watchTimeOverTime: response.channelWatchTimeOverTime };
      }
      return fetchFn<WatchTimeOverTimeResponse>({
        route: `${analyticsBaseRoute}/watch-time-over-time${groupedDateRangeQuery}`,
        options: { method: "GET", headers: headers.current },
      });
    },
    enabled: !!token && (isChannel || !!videoId),
    refetchOnWindowFocus: false,
  });

  const {
    data: completionBucketsData,
    isLoading: isCompletionBucketsLoading,
    isError: isCompletionBucketsError,
  } = useQuery<CompletionBucketsResponse>({
    queryKey: ["video-analytics-completion-buckets", videoId, range, dateRangeQuery],
    queryFn: () =>
      fetchFn<CompletionBucketsResponse>({
        route: `api/analytics/${videoId}/completion-buckets${dateRangeQuery}`,
        options: { method: "GET", headers: headers.current },
      }),
    enabled: !!token && !!videoId && !isChannel && hasRecording,
    refetchOnWindowFocus: false,
  });

  const completionBuckets = completionBucketsData?.completionBuckets;
  const completionBucketChartData = useMemo<CompletionBucketPoint[]>(
    () =>
      completionBuckets
        ? [
            { bucket: "<25%", viewers: completionBuckets["<25%"] },
            { bucket: "25–50%", viewers: completionBuckets["25-50%"] },
            { bucket: "50–75%", viewers: completionBuckets["50-75%"] },
            { bucket: "75–95%", viewers: completionBuckets["75-95%"] },
            { bucket: ">95%", viewers: completionBuckets[">95%"] },
          ]
        : [],
    [completionBuckets],
  );

  const timeSeriesData = useMemo(() => {
    const points = new Map<string, TimeSeriesPoint>();

    if (activeTimeSeries.watchTime) {
      for (const point of watchTimeOverTimeData?.watchTimeOverTime ?? []) {
        points.set(point.periodStart, {
          ...points.get(point.periodStart),
          periodStart: point.periodStart,
          watchTime: point.watchTime,
        });
      }
    }
    if (activeTimeSeries.views) {
      for (const point of viewsOverTimeData?.viewsOverTime ?? []) {
        points.set(point.periodStart, {
          ...points.get(point.periodStart),
          periodStart: point.periodStart,
          views: point.views,
        });
      }
    }

    return Array.from(points.values()).sort(
      (a, b) => new Date(a.periodStart).getTime() - new Date(b.periodStart).getTime(),
    );
  }, [activeTimeSeries, viewsOverTimeData, watchTimeOverTimeData]);

  const activeSeriesConfigs = useMemo<TimeSeriesSeriesConfig[]>(() => {
    const configs: TimeSeriesSeriesConfig[] = [];
    if (activeTimeSeries.watchTime) {
      configs.push({
        key: "watchTime",
        label: t("videoAnalyticsWatchTimeOverTime"),
        stroke: "var(--analyticsWatchTimeOverTime)",
        yAxisId: "watchTime",
        isWatchTime: true,
      });
    }
    if (activeTimeSeries.views) {
      configs.push({
        key: "views",
        label: t("videoAnalyticsViewsOverTime"),
        stroke: "var(--analyticsViewsOverTime)",
        yAxisId: "counts",
      });
    }
    return configs;
  }, [activeTimeSeries, t]);

  const hasActiveTimeSeries = activeSeriesConfigs.length > 0;
  const isTimeSeriesLoading =
    hasActiveTimeSeries &&
    ((activeTimeSeries.watchTime && isWatchTimeOverTimeLoading) ||
      (activeTimeSeries.views && isViewsOverTimeLoading));
  const isTimeSeriesError =
    hasActiveTimeSeries &&
    ((activeTimeSeries.watchTime && isWatchTimeOverTimeError) ||
      (activeTimeSeries.views && isViewsOverTimeError));

  const {
    data: audienceData,
    isLoading: isAudienceLoading,
    isError: isAudienceError,
  } = useQuery({
    queryKey: ["analytics-audience", analyticsScope, range, dateRangeQuery],
    queryFn: async () => {
      if (isChannel) {
        const [device, operatingSystem] = await Promise.all([
          fetchFn<ChannelDeviceSplitResponse>({
            route: `${analyticsBaseRoute}/device-split${dateRangeQuery}`,
            options: { method: "GET", headers: headers.current },
          }),
          fetchFn<ChannelOperatingSystemSplitResponse>({
            route: `${analyticsBaseRoute}/operating-system-split${dateRangeQuery}`,
            options: { method: "GET", headers: headers.current },
          }),
        ]);
        return {
          device: { success: device.success, deviceSplit: device.channelDeviceSplit },
          operatingSystem: {
            success: operatingSystem.success,
            operatingSystemSplit: operatingSystem.channelOperatingSystemSplit,
          },
        };
      }
      const [device, operatingSystem] = await Promise.all([
        fetchFn<DeviceSplitResponse>({
          route: `${analyticsBaseRoute}/device-split${dateRangeQuery}`,
          options: { method: "GET", headers: headers.current },
        }),
        fetchFn<OperatingSystemSplitResponse>({
          route: `${analyticsBaseRoute}/operating-system-split${dateRangeQuery}`,
          options: { method: "GET", headers: headers.current },
        }),
      ]);
      return { device, operatingSystem };
    },
    enabled: !!token && (isChannel || !!videoId),
    refetchOnWindowFocus: false,
  });

  const deviceSplit = audienceData?.device.deviceSplit;
  const operatingSystemSplit = audienceData?.operatingSystem.operatingSystemSplit;

  const deviceItems = useMemo<DonutItem[]>(
    () =>
      buildDeviceDonutItems(deviceSplit, {
        desktop: t("videoAnalyticsDesktop"),
        phone: t("videoAnalyticsPhone"),
        tablet: t("videoAnalyticsTablet"),
        other: t("videoAnalyticsOther"),
      }),
    [deviceSplit, t],
  );

  const operatingSystemItems = useMemo<DonutItem[]>(
    () => buildOsDonutItems(operatingSystemSplit, t("videoAnalyticsOther")),
    [operatingSystemSplit, t],
  );

  const {
    data: geographicData,
    isLoading: isGeographicLoading,
    isError: isGeographicError,
  } = useQuery<GeographicBreakdownResponse>({
    queryKey: ["analytics-geographic", analyticsScope, range, dateRangeQuery],
    queryFn: async () => {
      if (isChannel) {
        const response = await fetchFn<ChannelGeographicBreakdownResponse>({
          route: `${analyticsBaseRoute}/geographic-breakdown${dateRangeQuery}`,
          options: { method: "GET", headers: headers.current },
        });
        return {
          success: response.success,
          geographicBreakdown: response.channelGeographicBreakdown,
        };
      }
      return fetchFn<GeographicBreakdownResponse>({
        route: `${analyticsBaseRoute}/geographic-breakdown${dateRangeQuery}`,
        options: { method: "GET", headers: headers.current },
      });
    },
    enabled: !!token && (isChannel || !!videoId),
    refetchOnWindowFocus: false,
  });

  const geographicBreakdown = useMemo(
    () => geographicData?.geographicBreakdown ?? {},
    [geographicData],
  );

  return (
    <main className="myVideos videoAnalyticsPage">
      <Sidebar />

      <div className="content libraryContent">
        <div className="holder libraryShell videoAnalyticsShell">
          <div className="libraryHeader">
            <div className="libraryHeading">
              <h1>{t(isChannel ? "channelAnalyticsTitle" : "videoAnalyticsTitle")}</h1>
              <p>{t(isChannel ? "channelAnalyticsDescription" : "videoAnalyticsDescription")}</p>
            </div>
          </div>

          {!isChannel &&
            (!videoId ? (
              <p className="videoAnalyticsMessage">{t("videoAnalyticsMissingVideo")}</p>
            ) : isLoading ? (
              <div
                className="videoAnalyticsCard videoAnalyticsCardLoading"
                aria-label={t("videoAnalyticsLoading")}
              />
            ) : isError || !video ? (
              <p className="videoAnalyticsMessage">{t("videoAnalyticsLoadFailed")}</p>
            ) : (
              <section className="videoAnalyticsCard">
                <div className="videoAnalyticsThumbnail">
                  <img src={getVideoThumbnail(video)} alt={video.title} />
                  <span>{formatDuration(video.duration_seconds)}</span>
                </div>

                <div className="videoAnalyticsInfo">
                  <h2>{video.title}</h2>
                  <p>{video.uploader_name}</p>
                  <div className="videoAnalyticsMeta">
                    <span>{formatViews(video.view_count)}</span>
                    <span>{formatDate(video.published_at || video.created_at)}</span>
                  </div>
                </div>
              </section>
            ))}

          <AnalyticsFilterBar
            range={range}
            onRangeChange={setRange}
            groupBy={groupBy}
            onGroupByChange={setGroupBy}
            customFromDate={customFromDate}
            customToDate={customToDate}
            onCustomFromChange={handleCustomFromChange}
            onCustomToChange={handleCustomToChange}
          />

          <AnalyticsOverviewGrid
            title={t("videoAnalyticsOverview")}
            description={t(
              isChannel
                ? "channelAnalyticsOverviewDescription"
                : "videoAnalyticsOverviewDescription",
            )}
            loadingLabel={t("videoAnalyticsOverviewLoading")}
            errorLabel={t("videoAnalyticsOverviewFailed")}
            isLoading={isOverviewLoading}
            isError={isOverviewError || !overview}
            skeletonCount={7}
            cards={overviewCards}
          />

          <section className="videoAnalyticsEngagement" hidden={!isChannel && !hasRecording}>
            <h2>
              {t(isChannel ? "channelAnalyticsAverageEngagement" : "videoAnalyticsEngagement")}
            </h2>
            <p className="videoAnalyticsSectionDescription">
              {t(
                isChannel
                  ? "channelAnalyticsAverageEngagementDescription"
                  : "videoAnalyticsEngagementDescription",
              )}
            </p>

            {isEngagementLoading ? (
              <div
                className="videoAnalyticsEngagementLoading loading"
                aria-label={t("videoAnalyticsEngagementLoading")}
              />
            ) : isEngagementError || !hasEngagementData ? (
              <p className="videoAnalyticsOverviewError">{t("videoAnalyticsEngagementFailed")}</p>
            ) : (
              <EngagementMeter
                percentage={engagementPercentage}
                resetKey={range}
                label={t(
                  isChannel ? "channelAnalyticsAverageEngagement" : "videoAnalyticsEngagement",
                )}
              />
            )}
          </section>

          {isChannel && (
            <AnalyticsRankedMediaList
              title={t("channelAnalyticsBestVideos")}
              description={t("channelAnalyticsBestVideosDescription")}
              loadingLabel={t("channelAnalyticsBestVideosLoading")}
              errorLabel={t("channelAnalyticsBestVideosFailed")}
              emptyLabel={t("channelAnalyticsBestVideosEmpty")}
              isLoading={isBestPerformingVideosLoading}
              isError={isBestPerformingVideosError}
              items={bestVideoItems}
            />
          )}

          <section className="videoAnalyticsGraphs">
            <h2>{t("videoAnalyticsAudienceGraphs")}</h2>
            <p className="videoAnalyticsSectionDescription">
              {t(
                isChannel
                  ? "channelAnalyticsGraphsDescription"
                  : "videoAnalyticsAudienceGraphsDescription",
              )}
            </p>

            <div className="videoAnalyticsGraphTabs" aria-label={t("videoAnalyticsAudienceGraphs")}>
              <button
                className="watchTime"
                type="button"
                aria-pressed={activeTimeSeries.watchTime}
                onClick={() =>
                  setActiveTimeSeries((current) => ({
                    ...current,
                    watchTime: !current.watchTime,
                  }))
                }
              >
                <i aria-hidden="true" />
                {t("videoAnalyticsWatchTimeOverTime")}
              </button>
              <button
                className="views"
                type="button"
                aria-pressed={activeTimeSeries.views}
                onClick={() =>
                  setActiveTimeSeries((current) => ({
                    ...current,
                    views: !current.views,
                  }))
                }
              >
                <i aria-hidden="true" />
                {t("videoAnalyticsViewsOverTime")}
              </button>
            </div>

            {isTimeSeriesLoading ? (
              <div
                className="videoAnalyticsLineChart loading"
                aria-label={t("videoAnalyticsGraphsLoading")}
              />
            ) : isTimeSeriesError ? (
              <p className="videoAnalyticsOverviewError">{t("videoAnalyticsGraphsFailed")}</p>
            ) : !hasActiveTimeSeries ? null : !timeSeriesData.length ? (
              <p className="videoAnalyticsGraphEmpty">{t("videoAnalyticsGraphsEmpty")}</p>
            ) : (
              <LazyAnalyticsTimeSeries
                data={timeSeriesData}
                series={activeSeriesConfigs}
                groupBy={groupBy}
                locale={locale}
                loadingLabel={t("videoAnalyticsGraphsLoading")}
              />
            )}

            {!isChannel && hasRecording && (
              <>
                <div
                  className="videoAnalyticsGraphTabs videoAnalyticsCompletionToggle"
                  aria-label={t("videoAnalyticsCompletionBuckets")}
                >
                  <button
                    className="completionBuckets"
                    type="button"
                    aria-pressed={isCompletionBucketsActive}
                    onClick={() => setIsCompletionBucketsActive((current) => !current)}
                  >
                    <i aria-hidden="true" />
                    {t("videoAnalyticsCompletionBuckets")}
                  </button>
                </div>

                {isCompletionBucketsActive &&
                  (isCompletionBucketsLoading ? (
                    <div
                      className="videoAnalyticsLineChart loading"
                      aria-label={t("videoAnalyticsGraphsLoading")}
                    />
                  ) : isCompletionBucketsError || !completionBuckets ? (
                    <p className="videoAnalyticsOverviewError">
                      {t("videoAnalyticsCompletionBucketsFailed")}
                    </p>
                  ) : (
                    <LazyCompletionBuckets
                      data={completionBucketChartData}
                      locale={locale}
                      viewersLabel={t("videoAnalyticsViewers")}
                      loadingLabel={t("videoAnalyticsGraphsLoading")}
                    />
                  ))}
              </>
            )}

            {!hasActiveTimeSeries && (isChannel || !isCompletionBucketsActive) && (
              <p className="videoAnalyticsGraphEmpty">{t("videoAnalyticsGraphsNoneSelected")}</p>
            )}
          </section>

          <AnalyticsAudienceSection
            description={t(
              isChannel
                ? "channelAnalyticsAudienceDescription"
                : "videoAnalyticsAudienceBreakdownDescription",
            )}
            isLoading={isAudienceLoading}
            isError={isAudienceError}
            hasData={!!deviceSplit && !!operatingSystemSplit}
            deviceItems={deviceItems}
            deviceTotal={deviceSplit?.totalViews ?? 0}
            operatingSystemItems={operatingSystemItems}
            operatingSystemTotal={operatingSystemSplit?.totalViews ?? 0}
          />

          <GeographicBreakdownSection
            breakdown={geographicBreakdown}
            isLoading={isGeographicLoading}
            isError={isGeographicError}
            description={t(
              isChannel
                ? "channelAnalyticsGeographicDescription"
                : "videoAnalyticsGeographicBreakdownDescription",
            )}
          />
        </div>
      </div>
    </main>
  );
}

export default VideoAnalyticsPage;
