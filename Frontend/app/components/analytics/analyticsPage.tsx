"use client";

import "~/styles/analytics.css";
import { createAnalyticsReportPreview } from "./analyticsReportPreview";
import { VideoLockOverlay } from "~/components/shared/videoLockOverlay";
import { getVideoThumbnail } from "~/components/shared/videoMedia";
import { isRoleLocked, type VideoCardAccess } from "~/authorization/videoAudience";
import { useAuthorization } from "~/authorization/authorization";
import { P } from "~/authorization/permissions";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchFn, fetchApiResponse } from "~/API";
import PlatformSidebar from "~/components/platformPage/sidebar/platformSidebar";
import { AnalyticsSVG, PlaylistSVG } from "~/constants";
import { env } from "~/env";
import {
  formatDate,
  formatDescription,
  formatDuration,
  formatViews,
  getToken,
} from "~/functions";
import { useI18n } from "~/i18n";
import DefaultThumbnail from "../../../assets/DefaultThumbnail.webp";
import GeographicBreakdownSection, {
  type GeographicBreakdown,
} from "./geographicBreakdown";
import PageLoader from "../loaders/pageLoader";
import {
  buildDeviceDonutItems,
  buildOsDonutItems,
  formatWatchTime,
  useAnalyticsDateRange,
  type AnalyticsOverviewCardItem,
  type DeviceSplitData,
  type DonutItem,
  type OperatingSystemSplitData,
} from "./analyticsShared";
import { EngagementMeter } from "./engagementMeter";
import { AnalyticsFilterBar } from "./analyticsFilterBar";
import { AnalyticsOverviewGrid } from "./analyticsOverviewGrid";
import {
  AnalyticsRankedMediaList,
  type RankedMediaItem,
} from "./analyticsRankedMediaList";
import {
  AnalyticsAudienceSection,
  LazyAnalyticsTimeSeries,
} from "./analyticsChartSections";
import type { TimeSeriesSeriesConfig } from "./analyticsCharts";

type PlatformTimeSeriesMetric = "watchTime" | "views" | "signups" | "activeUsers";

type PlatformOverviewResponse = {
  success: boolean;
  platformOverview: {
    totalUsers: number;
    newUsers: number;
    videoCount: number;
    playlistCount: number;
    videoViews: number;
    watchTime: number;
    avgWatchTimePerViewer: number;
    videoLikes: number;
    videoDislikes: number;
    videoComments: number;
    playlistSaves: number;
  };
};

type PlatformEngagementResponse = {
  success: boolean;
  averageEngagementPerVideo: number;
};

type TopViewedVideo = VideoCardAccess & {
  id: string;
  title: string;
  thumbnail_url: string | null;
  mux_thumbnail_url?: string | null;
  duration_seconds: number;
  view_count: number;
  period_views: number;
  created_at: string;
  uploader_name: string;
  description: string;
};

type TopViewedVideosResponse = {
  success: boolean;
  topViewedVideos: TopViewedVideo[];
};

type TopViewedPlaylist = {
  id: string;
  title: string;
  thumbnail_url: string | null;
  mux_thumbnail_url?: string | null;
  view_count: number;
  video_count: number;
  period_views: number;
  created_at: string;
  status: "public" | "private";
  description: string;
};

type TopViewedPlaylistsResponse = {
  success: boolean;
  topViewedPlaylists: TopViewedPlaylist[];
};

type PlatformDeviceSplitResponse = {
  success: boolean;
  platformDeviceSplit: DeviceSplitData;
};

type PlatformOperatingSystemSplitResponse = {
  success: boolean;
  platformOperatingSystemSplit: OperatingSystemSplitData;
};

type PlatformGeographicBreakdownResponse = {
  success: boolean;
  platformGeographicBreakdown: GeographicBreakdown;
};

type PlatformViewsOverTimeResponse = {
  success: boolean;
  platformViewsOverTime: Array<{ periodStart: string; views: number }>;
};

type PlatformWatchTimeOverTimeResponse = {
  success: boolean;
  platformWatchTimeOverTime: Array<{ periodStart: string; watchTime: number }>;
};

type PlatformSignupsOverTimeResponse = {
  success: boolean;
  platformSignupsOverTime: Array<{ periodStart: string; signups: number }>;
};

type PlatformActiveUsersOverTimeResponse = {
  success: boolean;
  platformActiveUsersOverTime: Array<{ periodStart: string; activeUsers: number }>;
};

type PlatformTimeSeriesPoint = {
  periodStart: string;
  watchTime?: number;
  views?: number;
  signups?: number;
  activeUsers?: number;
};

function DownloadIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M8 17H6.5A4.5 4.5 0 0 1 6 8.03 6 6 0 0 1 17.64 9.5H18a3.5 3.5 0 0 1 0 7h-2"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M12 11v9m0 0-3-3m3 3 3-3"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function getFilenameFromDisposition(disposition: string | null) {
  if (!disposition) return "platform-analytics.pdf";

  const utf8Match = disposition.match(/filename\*\s*=\s*UTF-8''([^;]+)/i);
  if (utf8Match?.[1]) return decodeURIComponent(utf8Match[1].trim().replace(/["']/g, ""));

  const filenameMatch = disposition.match(/filename\s*=\s*("?)([^";]+)\1/i);
  return filenameMatch?.[2]?.trim() || "platform-analytics.pdf";
}

function Analytics() {
  const { locale, t } = useI18n();
  const { can } = useAuthorization();
  const headers = useRef(new Headers());
  const [token, setToken] = useState("");
  const [isGeneratingReport, setIsGeneratingReport] = useState(false);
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
  } = useAnalyticsDateRange("last30");
  const [activeTimeSeries, setActiveTimeSeries] = useState<
    Record<PlatformTimeSeriesMetric, boolean>
  >({
    watchTime: true,
    views: true,
    signups: true,
    activeUsers: true,
  });

  useEffect(() => {
    const userToken = getToken();
    if (!userToken) return;

    headers.current.set("Content-Type", "application/json");
    headers.current.set("Authorization", `Bearer ${userToken}`);
    setToken(userToken);
  }, []);

  const {
    data: overviewData,
    isLoading: isOverviewLoading,
    isError: isOverviewError,
  } = useQuery<PlatformOverviewResponse>({
    queryKey: ["platform-analytics-overview", range, dateRangeQuery],
    queryFn: () =>
      fetchFn<PlatformOverviewResponse>({
        route: `api/analytics/platform/overview${dateRangeQuery}`,
        options: { method: "GET", headers: headers.current },
      }),
    enabled: !!token,
    refetchOnWindowFocus: false,
  });

  const {
    data: engagementData,
    isLoading: isEngagementLoading,
    isError: isEngagementError,
  } = useQuery<PlatformEngagementResponse>({
    queryKey: ["platform-analytics-average-engagement", range, dateRangeQuery],
    queryFn: () =>
      fetchFn<PlatformEngagementResponse>({
        route: `api/analytics/platform/average-engagement-per-video${dateRangeQuery}`,
        options: { method: "GET", headers: headers.current },
      }),
    enabled: !!token,
    refetchOnWindowFocus: false,
  });

  const {
    data: viewsOverTimeData,
    isLoading: isViewsOverTimeLoading,
    isError: isViewsOverTimeError,
  } = useQuery<PlatformViewsOverTimeResponse>({
    queryKey: ["platform-analytics-views-over-time", range, groupBy, groupedDateRangeQuery],
    queryFn: () =>
      fetchFn<PlatformViewsOverTimeResponse>({
        route: `api/analytics/platform/views-over-time${groupedDateRangeQuery}`,
        options: { method: "GET", headers: headers.current },
      }),
    enabled: !!token,
    refetchOnWindowFocus: false,
  });

  const {
    data: watchTimeOverTimeData,
    isLoading: isWatchTimeOverTimeLoading,
    isError: isWatchTimeOverTimeError,
  } = useQuery<PlatformWatchTimeOverTimeResponse>({
    queryKey: ["platform-analytics-watch-time-over-time", range, groupBy, groupedDateRangeQuery],
    queryFn: () =>
      fetchFn<PlatformWatchTimeOverTimeResponse>({
        route: `api/analytics/platform/watch-time-over-time${groupedDateRangeQuery}`,
        options: { method: "GET", headers: headers.current },
      }),
    enabled: !!token,
    refetchOnWindowFocus: false,
  });

  const {
    data: signupsOverTimeData,
    isLoading: isSignupsOverTimeLoading,
    isError: isSignupsOverTimeError,
  } = useQuery<PlatformSignupsOverTimeResponse>({
    queryKey: ["platform-analytics-signups-over-time", range, groupBy, groupedDateRangeQuery],
    queryFn: () =>
      fetchFn<PlatformSignupsOverTimeResponse>({
        route: `api/analytics/platform/signups-over-time${groupedDateRangeQuery}`,
        options: { method: "GET", headers: headers.current },
      }),
    enabled: !!token,
    refetchOnWindowFocus: false,
  });

  const {
    data: activeUsersOverTimeData,
    isLoading: isActiveUsersOverTimeLoading,
    isError: isActiveUsersOverTimeError,
  } = useQuery<PlatformActiveUsersOverTimeResponse>({
    queryKey: ["platform-analytics-active-users-over-time", range, groupBy, groupedDateRangeQuery],
    queryFn: () =>
      fetchFn<PlatformActiveUsersOverTimeResponse>({
        route: `api/analytics/platform/active-users-over-time${groupedDateRangeQuery}`,
        options: { method: "GET", headers: headers.current },
      }),
    enabled: !!token,
    refetchOnWindowFocus: false,
  });

  const {
    data: topViewedVideosData,
    isLoading: isTopViewedVideosLoading,
    isError: isTopViewedVideosError,
  } = useQuery<TopViewedVideosResponse>({
    queryKey: ["platform-analytics-top-viewed-videos", range, dateRangeQuery],
    queryFn: () =>
      fetchFn<TopViewedVideosResponse>({
        route: `api/analytics/platform/top-viewed-videos${dateRangeQuery}`,
        options: { method: "GET", headers: headers.current },
      }),
    enabled: !!token,
    refetchOnWindowFocus: false,
  });

  const {
    data: topViewedPlaylistsData,
    isLoading: isTopViewedPlaylistsLoading,
    isError: isTopViewedPlaylistsError,
  } = useQuery<TopViewedPlaylistsResponse>({
    queryKey: ["platform-analytics-top-viewed-playlists", range, dateRangeQuery],
    queryFn: () =>
      fetchFn<TopViewedPlaylistsResponse>({
        route: `api/analytics/platform/top-viewed-playlists${dateRangeQuery}`,
        options: { method: "GET", headers: headers.current },
      }),
    enabled: !!token,
    refetchOnWindowFocus: false,
  });

  const {
    data: audienceData,
    isLoading: isAudienceLoading,
    isError: isAudienceError,
  } = useQuery({
    queryKey: ["platform-analytics-audience", range, dateRangeQuery],
    queryFn: async () => {
      const [device, operatingSystem] = await Promise.all([
        fetchFn<PlatformDeviceSplitResponse>({
          route: `api/analytics/platform/device-split${dateRangeQuery}`,
          options: { method: "GET", headers: headers.current },
        }),
        fetchFn<PlatformOperatingSystemSplitResponse>({
          route: `api/analytics/platform/operating-system-split${dateRangeQuery}`,
          options: { method: "GET", headers: headers.current },
        }),
      ]);
      return { device, operatingSystem };
    },
    enabled: !!token,
    refetchOnWindowFocus: false,
  });

  const {
    data: geographicData,
    isLoading: isGeographicLoading,
    isError: isGeographicError,
  } = useQuery<PlatformGeographicBreakdownResponse>({
    queryKey: ["platform-analytics-geographic", range, dateRangeQuery],
    queryFn: () =>
      fetchFn<PlatformGeographicBreakdownResponse>({
        route: `api/analytics/platform/geographic-breakdown${dateRangeQuery}`,
        options: { method: "GET", headers: headers.current },
      }),
    enabled: !!token,
    refetchOnWindowFocus: false,
  });

  const overview = overviewData?.platformOverview;
  const engagementPercentage = Math.min(
    100,
    Math.max(0, (engagementData?.averageEngagementPerVideo ?? 0) * 100),
  );

  const overviewCards = useMemo<AnalyticsOverviewCardItem[]>(() => {
    if (!overview) return [];
    return [
      {
        label: t("platformAnalyticsTotalUsers"),
        value: overview.totalUsers.toLocaleString(locale),
        description: t("platformAnalyticsTotalUsersHelp"),
      },
      {
        label: t("platformAnalyticsNewUsers"),
        value: overview.newUsers.toLocaleString(locale),
        description: t("platformAnalyticsNewUsersHelp"),
      },
      {
        label: t("platformAnalyticsContent"),
        value: `${overview.videoCount.toLocaleString(locale)} / ${overview.playlistCount.toLocaleString(locale)}`,
        description: t("platformAnalyticsContentHelp"),
      },
      {
        label: t("platformAnalyticsVideoViews"),
        value: overview.videoViews.toLocaleString(locale),
        description: t("platformAnalyticsVideoViewsHelp"),
      },
      {
        label: t("videoAnalyticsWatchTime"),
        value: formatWatchTime(overview.watchTime, true),
        description: t("platformAnalyticsWatchTimeHelp"),
      },
      {
        label: t("videoAnalyticsAverageWatchTime"),
        value: formatWatchTime(overview.avgWatchTimePerViewer),
        description: t("videoAnalyticsAverageWatchTimeHelp"),
      },
      {
        label: t("platformAnalyticsVideoReactions"),
        value: (overview.videoLikes + overview.videoDislikes).toLocaleString(locale),
        description: t("platformAnalyticsVideoReactionsHelp", {
          likes: overview.videoLikes.toLocaleString(locale),
          dislikes: overview.videoDislikes.toLocaleString(locale),
        }),
      },
      {
        label: t("platformAnalyticsPlaylistSaves"),
        value: overview.playlistSaves.toLocaleString(locale),
        description: t("platformAnalyticsPlaylistSavesHelp"),
      },
    ];
  }, [locale, overview, t]);

  const timeSeriesData = useMemo(() => {
    const points = new Map<string, PlatformTimeSeriesPoint>();

    if (activeTimeSeries.watchTime) {
      for (const point of watchTimeOverTimeData?.platformWatchTimeOverTime ?? []) {
        points.set(point.periodStart, {
          ...points.get(point.periodStart),
          periodStart: point.periodStart,
          watchTime: point.watchTime,
        });
      }
    }
    if (activeTimeSeries.views) {
      for (const point of viewsOverTimeData?.platformViewsOverTime ?? []) {
        points.set(point.periodStart, {
          ...points.get(point.periodStart),
          periodStart: point.periodStart,
          views: point.views,
        });
      }
    }
    if (activeTimeSeries.signups) {
      for (const point of signupsOverTimeData?.platformSignupsOverTime ?? []) {
        points.set(point.periodStart, {
          ...points.get(point.periodStart),
          periodStart: point.periodStart,
          signups: point.signups,
        });
      }
    }
    if (activeTimeSeries.activeUsers) {
      for (const point of activeUsersOverTimeData?.platformActiveUsersOverTime ?? []) {
        points.set(point.periodStart, {
          ...points.get(point.periodStart),
          periodStart: point.periodStart,
          activeUsers: point.activeUsers,
        });
      }
    }

    return Array.from(points.values()).sort(
      (a, b) => new Date(a.periodStart).getTime() - new Date(b.periodStart).getTime(),
    );
  }, [
    activeTimeSeries,
    activeUsersOverTimeData,
    signupsOverTimeData,
    viewsOverTimeData,
    watchTimeOverTimeData,
  ]);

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
    if (activeTimeSeries.signups) {
      configs.push({
        key: "signups",
        label: t("platformAnalyticsSignupsOverTime"),
        stroke: "var(--analyticsSignupsOverTime)",
        yAxisId: "counts",
      });
    }
    if (activeTimeSeries.activeUsers) {
      configs.push({
        key: "activeUsers",
        label: t("platformAnalyticsActiveUsersOverTime"),
        stroke: "var(--analyticsActiveUsersOverTime)",
        yAxisId: "counts",
      });
    }
    return configs;
  }, [activeTimeSeries, t]);

  const hasActiveTimeSeries = activeSeriesConfigs.length > 0;
  const isTimeSeriesLoading =
    hasActiveTimeSeries &&
    ((activeTimeSeries.watchTime && isWatchTimeOverTimeLoading) ||
      (activeTimeSeries.views && isViewsOverTimeLoading) ||
      (activeTimeSeries.signups && isSignupsOverTimeLoading) ||
      (activeTimeSeries.activeUsers && isActiveUsersOverTimeLoading));
  const isTimeSeriesError =
    hasActiveTimeSeries &&
    ((activeTimeSeries.watchTime && isWatchTimeOverTimeError) ||
      (activeTimeSeries.views && isViewsOverTimeError) ||
      (activeTimeSeries.signups && isSignupsOverTimeError) ||
      (activeTimeSeries.activeUsers && isActiveUsersOverTimeError));

  const deviceSplit = audienceData?.device.platformDeviceSplit;
  const operatingSystemSplit = audienceData?.operatingSystem.platformOperatingSystemSplit;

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

  const topVideoItems = useMemo<RankedMediaItem[]>(
    () =>
      (topViewedVideosData?.topViewedVideos ?? []).map((video) => {
        const locked = isRoleLocked(video);
        return {
          id: video.id,
          title: video.title,
          description: formatDescription(video.description || t("adminNoDescription")),
          thumbnailUrl: getVideoThumbnail(video) || DefaultThumbnail,
          durationBadge: locked ? undefined : formatDuration(video.duration_seconds),
          lockedBanner: locked,
          thumbnailOverlay: locked ? <VideoLockOverlay /> : undefined,
          meta: [
            t("platformAnalyticsPeriodViews", { count: video.period_views.toLocaleString(locale) }),
            formatViews(video.view_count),
            formatDate(video.created_at),
          ],
          actionTo: `/video-analytics?video=${video.id}`,
          actionLabel: t("channelAnalyticsViewAnalytics"),
          actionAriaLabel: `${t("channelAnalyticsViewAnalytics")}: ${video.title}`,
          actionIcon: AnalyticsSVG,
        };
      }),
    [locale, t, topViewedVideosData],
  );

  const topPlaylistItems = useMemo<RankedMediaItem[]>(
    () =>
      (topViewedPlaylistsData?.topViewedPlaylists ?? []).map((playlist) => ({
        id: playlist.id,
        title: playlist.title,
        description: formatDescription(playlist.description || t("adminNoDescription")),
        thumbnailUrl: playlist.thumbnail_url || DefaultThumbnail,
        meta: [
          t("platformAnalyticsVideoCount", { count: playlist.video_count.toLocaleString(locale) }),
          t("platformAnalyticsPeriodViews", { count: playlist.period_views.toLocaleString(locale) }),
          formatViews(playlist.view_count),
          formatDate(playlist.created_at),
        ],
        actionTo: `/playlist/${playlist.id}`,
        actionLabel: t("adminOpenPlaylist"),
        actionAriaLabel: `${t("adminOpenPlaylist")}: ${playlist.title}`,
        actionIcon: PlaylistSVG,
        cardClassName: "platformAnalyticsPlaylistCard",
      })),
    [locale, t, topViewedPlaylistsData],
  );

  const geographicBreakdown = useMemo(
    () => geographicData?.platformGeographicBreakdown ?? {},
    [geographicData],
  );

  const reportUrl = useMemo(() => {
    const url = new URL(`${env.apiBaseUrl}/api/reports/video-analytics.pdf`);
    if (range === "custom") {
      url.searchParams.set("fromDate", new Date(`${customFromDate}T00:00:00.000Z`).toISOString());
      url.searchParams.set("toDate", new Date(`${customToDate}T23:59:59.999Z`).toISOString());
    } else if (range !== "all") {
      url.searchParams.set("range", range);
    }
    url.searchParams.set("groupBy", groupBy);
    return url.toString();
  }, [customFromDate, customToDate, groupBy, range]);

  const openAnalyticsReport = async () => {
    if (!can(P.analyticsExport)) return;
    setIsGeneratingReport(true);
    const reportWindow = window.open("", "_blank");

    let preview: ReturnType<typeof createAnalyticsReportPreview> | undefined;
    try {
      if (reportWindow) {
        preview = createAnalyticsReportPreview(reportWindow, {
          generating: t("analyticsGeneratingPdf"),
          report: t("platformAnalytics"),
          failed: t("editorGenerateFailed"),
          close: t("close"),
        });
      }

      const response = await fetchApiResponse(reportUrl, {
        method: "GET",
        headers: headers.current,
      });
      if (!response.ok) throw new Error("Failed to fetch analytics report.");

      const pdfBlob = await response.blob();
      const filename = getFilenameFromDisposition(response.headers.get("content-disposition"));
      const pdfUrl = URL.createObjectURL(new Blob([pdfBlob], { type: "application/pdf" }));
      if (preview) {
        preview.showPdf(pdfUrl, filename);
      } else {
        window.open(pdfUrl, "_blank");
        window.setTimeout(() => URL.revokeObjectURL(pdfUrl), 60_000);
      }
    } catch (error) {
      console.error("Error opening analytics report:", error);
      preview?.showError();
    } finally {
      setIsGeneratingReport(false);
    }
  };

  const toggleMetric = (metric: PlatformTimeSeriesMetric) => {
    setActiveTimeSeries((current) => ({ ...current, [metric]: !current[metric] }));
  };

  return (
    <main className="myVideos analyticsPage videoAnalyticsPage">
      <PlatformSidebar />
      <PageLoader active={isGeneratingReport} />

      <div className="content libraryContent">
        <div className="holder libraryShell videoAnalyticsShell">
          <div className="libraryHeader">
            <div className="libraryHeading">
              <h1>{t("platformAnalytics")}</h1>
              <p>{t("platformAnalyticsDescription")}</p>
            </div>
            {can(P.analyticsExport) && (
              <button
                type="button"
                className="platformAnalyticsPdfButton"
                onClick={openAnalyticsReport}
                disabled={isGeneratingReport}
              >
                <DownloadIcon />
                {isGeneratingReport ? t("analyticsGeneratingPdf") : t("analyticsDownloadPdf")}
              </button>
            )}
          </div>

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
            description={t("platformAnalyticsOverviewDescription")}
            loadingLabel={t("videoAnalyticsOverviewLoading")}
            errorLabel={t("videoAnalyticsOverviewFailed")}
            isLoading={isOverviewLoading}
            isError={isOverviewError || !overview}
            skeletonCount={8}
            cards={overviewCards}
          />

          <section className="videoAnalyticsEngagement">
            <h2>{t("platformAnalyticsAverageEngagement")}</h2>
            <p className="videoAnalyticsSectionDescription">
              {t("platformAnalyticsAverageEngagementDescription")}
            </p>

            {isEngagementLoading ? (
              <div
                className="videoAnalyticsEngagementLoading loading"
                aria-label={t("videoAnalyticsEngagementLoading")}
              />
            ) : isEngagementError || !engagementData ? (
              <p className="videoAnalyticsOverviewError">{t("videoAnalyticsEngagementFailed")}</p>
            ) : (
              <EngagementMeter
                percentage={engagementPercentage}
                resetKey={`${range}-${groupBy}`}
                label={t("platformAnalyticsAverageEngagement")}
              />
            )}
          </section>

          <section className="videoAnalyticsGraphs">
            <h2>{t("platformAnalyticsActivityOverTime")}</h2>
            <p className="videoAnalyticsSectionDescription">
              {t("platformAnalyticsActivityOverTimeDescription")}
            </p>

            <div
              className="videoAnalyticsGraphTabs"
              aria-label={t("platformAnalyticsActivityOverTime")}
            >
              {(
                [
                  ["watchTime", "videoAnalyticsWatchTimeOverTime"],
                  ["views", "videoAnalyticsViewsOverTime"],
                  ["signups", "platformAnalyticsSignupsOverTime"],
                  ["activeUsers", "platformAnalyticsActiveUsersOverTime"],
                ] as const
              ).map(([metric, labelKey]) => (
                <button
                  key={metric}
                  className={metric}
                  type="button"
                  aria-pressed={activeTimeSeries[metric]}
                  onClick={() => toggleMetric(metric)}
                >
                  <i aria-hidden="true" />
                  {t(labelKey)}
                </button>
              ))}
            </div>

            {isTimeSeriesLoading ? (
              <div
                className="videoAnalyticsLineChart loading"
                aria-label={t("videoAnalyticsGraphsLoading")}
              />
            ) : isTimeSeriesError ? (
              <p className="videoAnalyticsOverviewError">{t("videoAnalyticsGraphsFailed")}</p>
            ) : !hasActiveTimeSeries ? (
              <p className="videoAnalyticsGraphEmpty">{t("videoAnalyticsGraphsNoneSelected")}</p>
            ) : !timeSeriesData.length ? (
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
          </section>

          <AnalyticsRankedMediaList
            title={t("platformAnalyticsTopViewedVideos")}
            description={t("platformAnalyticsTopViewedVideosDescription")}
            loadingLabel={t("platformAnalyticsTopViewedVideosLoading")}
            errorLabel={t("platformAnalyticsTopViewedVideosFailed")}
            emptyLabel={t("platformAnalyticsTopViewedVideosEmpty")}
            isLoading={isTopViewedVideosLoading}
            isError={isTopViewedVideosError}
            items={topVideoItems}
          />

          <AnalyticsRankedMediaList
            title={t("platformAnalyticsTopViewedPlaylists")}
            description={t("platformAnalyticsTopViewedPlaylistsDescription")}
            loadingLabel={t("platformAnalyticsTopViewedPlaylistsLoading")}
            errorLabel={t("platformAnalyticsTopViewedPlaylistsFailed")}
            emptyLabel={t("platformAnalyticsTopViewedPlaylistsEmpty")}
            isLoading={isTopViewedPlaylistsLoading}
            isError={isTopViewedPlaylistsError}
            items={topPlaylistItems}
          />

          <AnalyticsAudienceSection
            description={t("platformAnalyticsAudienceDescription")}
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
            description={t("platformAnalyticsGeographicDescription")}
          />
        </div>
      </div>
    </main>
  );
}

export default Analytics;
