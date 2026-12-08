import { appendTags } from "../shared/appendTags";
import { chapterStartSeconds } from "../shared/chapterTime";
import { VideoSectionHeading } from "../shared/videoSectionHeading";
import { DubbingPanel } from "./dubbingPanel";
import { VideoEditorTabs, type VideoEditorTab } from "./videoEditorTabs";
import { VideoChapterEditor } from "../shared/videoChapterEditor";
import { CaptionCueEditor } from "../shared/captionCueEditor";
import { appendCaption, canSaveCaptions, readCaptions, writeCaptions } from "../shared/captionDocument";
import { ReplaceVideoFile } from "./replaceVideoFile";
import { ThumbnailDropZone, isThumbnailImage } from "../shared/thumbnailDropZone";
import "~/styles/editor.css";
import type { PlaybackPolicy } from "../playback/useVideoPlayback";
import { VideoEditorPreview, useVideoPreviewRefresh } from "../shared/videoEditorPreview";
import { ThumbnailImage } from "../shared/thumbnailImage";
import { captionQueryString, useEditorCaptions, useGeneratedCaptions } from "./useEditorCaptions";
import { CaptionStatusMessage } from "../shared/captionStatusMessage";
import { getVideoThumbnail, type VideoMedia } from "../shared/videoMedia";
import { ThumbnailFramePreview } from "../shared/thumbnailFramePreview";
import { Link, useNavigate, useSearchParams } from "react-router";
import {
  useState,
  useRef,
  useLayoutEffect,
  type KeyboardEvent,
  useEffect,
  useMemo,
} from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChannelMenuSVG, PlaySVG, AISVG, UploadSVG, PostImageSVG, DescriptionSVG, TranscriptSVG } from "~/constants";
import { env } from "~/env";
import { ContributorsHeading } from "../shared/contributorsHeading";
import ContributorSearch from "~/components/uploadPage/contributorSearch";
import { fetchFn, fetchApiResponse } from "~/API";
import { getToken } from "~/functions";
import { PlaybackProtectionCard, VideoVisibilityCard } from "../shared/videoAccessCards";
import { usePublishedCaptions } from "../shared/usePublishedCaptions";
import { captionLanguageName } from "../shared/captionLanguage";
import { useDraftCaptionTrack } from "../shared/useDraftCaptionTrack";
import { CAPTION_LANGUAGES } from "../shared/captionLanguages";
import Sidebar from "../myVideosPage/sidebar/sidebar";
import { useI18n } from "~/i18n";
import statusStyles from "../uploadPage/uploadStatus.module.css";
import CustomSelect from "~/components/customSelect/customSelect";
import { EditorHeader } from "../shared/editorHeader";
import RoleRestrictionSection, { useRoleRestrictionDraft } from "../shared/roleRestrictionSection";
import { audiencePayload, readAudience, type VideoAudience } from "~/authorization/videoAudience";
import { useAuthorization } from "~/authorization/authorization";
import { P } from "~/authorization/permissions";



interface Contributor {
  id: string;
  name: string;
  image_url?: string;
}

interface Chapter {
  timestamp: string;
  title: string;
}

interface GenerateChaptersResponse {
  chapters: {
    startTime: number;
    title: string;
  }[];
}

interface VideoData extends VideoMedia, VideoAudience {
  id: string;
  title: string;
  description: string;
  mux_playback_id: string;
  playback_policy: PlaybackPolicy;
  duration_seconds: number;
  mux_thumbnail_time?: number | null;
  thumbnail_time?: number | null;
  tags: string[];
  chapters: { startTime: number; title: string }[];
  people: { id: string; name: string; image_url?: string; type: string }[];
  visibility: "public" | "private";
  published_at?: string | null;
}

type CaptionStatus = "loading" | "available" | "not_available" | "generating" | "error";

function formatSecondsToTimestamp(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  return `${hrs.toString().padStart(2, "0")}:${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
}


function formatThumbnailPickerTime(seconds: number): string {
  if (!Number.isFinite(seconds)) return "00:00";

  const safeTime = Math.max(0, Number(seconds.toFixed(2)));
  const wholeSeconds = Math.floor(safeTime);
  const fraction = safeTime.toFixed(2).slice(-2).replace(/0+$/, "");
  const suffix = fraction ? `.${fraction}` : "";
  if (wholeSeconds >= 3600) {
    return `${formatSecondsToTimestamp(wholeSeconds)}${suffix}`;
  }
  return `${Math.floor(wholeSeconds / 60).toString().padStart(2, "0")}:${(wholeSeconds % 60).toString().padStart(2, "0")}${suffix}`;
}

function clampThumbnailTime(seconds: number, duration: number): number {
  if (!Number.isFinite(seconds)) return 0;
  if (duration <= 0) return Math.max(0, seconds);
  return Math.min(Math.max(seconds, 0), Math.max(duration - 0.1, 0));
}

function parseThumbnailPickerInput(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;

  const parts = trimmed.split(":").map((part) => part.trim());
  if (parts.some((part) => part === "" || Number.isNaN(Number(part)))) {
    return null;
  }

  if (parts.length === 1) {
    return Number(parts[0]);
  }

  if (parts.length === 2) {
    return Number(parts[0]) * 60 + Number(parts[1]);
  }

  if (parts.length === 3) {
    return Number(parts[0]) * 3600 + Number(parts[1]) * 60 + Number(parts[2]);
  }

  return null;
}

function getInitialThumbnailTime(video?: VideoData | null): number {
  const duration = video?.duration_seconds ?? 0;
  const savedTime = video?.mux_thumbnail_time ?? video?.thumbnail_time;
  if (typeof savedTime === "number" && Number.isFinite(savedTime)) {
    return clampThumbnailTime(savedTime, duration);
  }
  return clampThumbnailTime(duration / 2, duration);
}

function localDateTimeValue(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function EditVideoPage() {
  const [searchParams] = useSearchParams();
  const videoId = searchParams.get("video");
  return <VideoEditor key={videoId} videoId={videoId} />;
}

function VideoEditor({ videoId }: { videoId: string | null }) {
  const { t, locale } = useI18n();
  const [activeTab, setActiveTab] = useState<VideoEditorTab>("preview");
  const { can } = useAuthorization();
  const queryClient = useQueryClient();
  const languageNames = useMemo(() => new Intl.DisplayNames([locale === "sr" ? "sr-Latn" : locale], { type: "language", fallback: "none" }), [locale]);
  const navigate = useNavigate();
  const { previewRevision, refreshVideoPreview } = useVideoPreviewRefresh(videoId);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState("");
  const [speakers, setSpeakers] = useState<Contributor[]>([]);
  const [oldSpeakers, setOldSpeakers] = useState<Contributor[]>([]);
  const [chairs, setChairs] = useState<Contributor[]>([]);
  const [oldChairs, setOldChairs] = useState<Contributor[]>([]);
  const [visibility, setVisibility] = useState<"public" | "private">("public");
  const [scheduleUpload, setScheduleUpload] = useState(false);
  const [oldScheduleUpload, setOldScheduleUpload] = useState(false);
  const [scheduledAt, setScheduledAt] = useState("");
  const [oldScheduledAt, setOldScheduledAt] = useState("");
  const [scheduleNow, setScheduleNow] = useState(Date.now);
  const scheduleModified = scheduleUpload !== oldScheduleUpload || (scheduleUpload && scheduledAt !== oldScheduledAt);
  const scheduledTime = new Date(scheduledAt).getTime();
  const scheduleInvalid = scheduleModified && scheduleUpload && (!Number.isFinite(scheduledTime) || scheduledTime <= scheduleNow);
  const scheduleMinimum = localDateTimeValue(new Date(Math.ceil(scheduleNow / 60_000) * 60_000));
  const scheduleTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  useEffect(() => {
    if (!scheduleUpload) return;
    const update = () => setScheduleNow(Date.now());
    update();
    const timer = window.setInterval(update, 30_000);
    window.addEventListener("focus", update);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", update); };
  }, [scheduleUpload]);
  const [captions, setCaptions] = useState("");
  const [oldCaptions, setOldCaptions] = useState("");
  const captionsValid = useMemo(() => canSaveCaptions(captions), [captions]);
  const [manualCaptionKey, setManualCaptionKey] = useState<string | null>(null);
  const [captionLanguage, setCaptionLanguage] = useState("en");
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [oldChapters, setOldChapters] = useState<Chapter[]>([]);

  // Tracking for changes
  const [oldTitle, setOldTitle] = useState("");
  const [oldDescription, setOldDescription] = useState("");
  const [oldTags, setOldTags] = useState<string[]>([]);
  const [roleRestriction, setRoleRestriction] = useRoleRestrictionDraft();
  const [savedRestriction, setSavedRestriction] = useRoleRestrictionDraft();
  const [preferredPolicy, setPlaybackPolicy] = useState<PlaybackPolicy | null>(null);
  const playbackPolicy = roleRestriction.enabled ? "signed" : preferredPolicy;
  const [oldPlaybackPolicy, setOldPlaybackPolicy] = useState<PlaybackPolicy | null>(null);
  const [isSavingAccess, setIsSavingAccess] = useState(false);
  const [accessError, setAccessError] = useState<string | null>(null);
  const accessSavePending = useRef(false);
  const [oldVisibility, setOldVisibility] = useState<"public" | "private">(
    "public"
  );
  const [thumbnailUrl, setThumbnailUrl] = useState<string | null>(null);
  const [pendingThumbnailFile, setPendingThumbnailFile] = useState<File | null>(
    null
  );
  const [pendingThumbnailUrl, setPendingThumbnailUrl] = useState<string | null>(
    null
  );
  const [thumbnailMarkedForRemoval, setThumbnailMarkedForRemoval] =
    useState(false);
  const [isThumbnailPickerOpen, setIsThumbnailPickerOpen] = useState(false);
  const [selectedThumbnailTime, setSelectedThumbnailTime] = useState(0);
  const [hasPendingVideoFrame, setHasPendingVideoFrame] = useState(false);
  const [thumbnailTimeInput, setThumbnailTimeInput] = useState("00:00");
  const savedThumbnailTime = useRef(0);

  // Caption status tracking
  const [isGeneratingCaptionDraft, setIsGeneratingCaptionDraft] = useState(false);
  const [captionStatus, setCaptionStatus] = useState<CaptionStatus>("loading");
  const [captionsModified, setCaptionsModified] = useState(false);
  const [speakersOrChairsModified, setSpeakersOrChairsModified] =
    useState(false);
  const chaptersModified = JSON.stringify(chapters) !== JSON.stringify(oldChapters);
  const [detailsModified, setDetailsModified] = useState(false);

  // Saving states
  const [isSavingCaptions, setIsSavingCaptions] = useState(false);
  const [isDeletingCaptions, setIsDeletingCaptions] = useState(false);
  const [isSavingContributors, setIsSavingContributors] = useState(false);
  const [isSavingChapters, setIsSavingChapters] = useState(false);
  const [isSavingDetails, setIsSavingDetails] = useState(false);
  const [isUploadingThumbnail, setIsUploadingThumbnail] = useState(false);
  const [isRemovingThumbnail, setIsRemovingThumbnail] = useState(false);
  const [isGeneratingChapters, setIsGeneratingChapters] = useState(false);

  // ─── AI generation loading states ────────────────────────────────────────
  const [isGeneratingTitle, setIsGeneratingTitle] = useState(false);
  const [isGeneratingDescription, setIsGeneratingDescription] = useState(false);
  const [isGeneratingTags, setIsGeneratingTags] = useState(false);
  // ─────────────────────────────────────────────────────────────────────────

  const [error, setError] = useState<string | null>(null);
  const thumbnailInputRef = useRef<HTMLInputElement | null>(null);

  const myHeaders = useRef(new Headers());
  const [token, setToken] = useState<string>("");

  useLayoutEffect(() => {
    const userToken = getToken();
    if (!userToken) return;
    setToken(userToken);

    myHeaders.current = new Headers();
    myHeaders.current.append("Content-Type", "application/json");
    myHeaders.current.append("Authorization", `Bearer ${userToken}`);
  }, []);

  // Fetch video data
  const {
    data: videoData,
    isLoading: isVideoLoading,
    isError: isVideoError,
  } = useQuery({
    queryKey: [`video${videoId}`, token],
    queryFn: () =>
      fetchFn({
        route: `api/videos/${videoId}`,
        options: {
          method: "GET",
          headers: myHeaders.current,
          cache: "no-store",
        },
      }) as Promise<VideoData | null>,
    enabled: !!token && !!videoId,
    refetchOnWindowFocus: false,
    refetchOnMount: "always",
  });


  const audienceMode = videoData?.audience_mode;
  const allowedRoleIds = videoData?.allowed_role_ids;
  const showLockedCard = videoData?.show_locked_card;
  useEffect(() => {
    const audience = readAudience({ audience_mode: audienceMode, allowed_role_ids: allowedRoleIds, show_locked_card: showLockedCard });
    setRoleRestriction(audience);
    setSavedRestriction(audience);
  }, [audienceMode, allowedRoleIds, showLockedCard, setRoleRestriction, setSavedRestriction]);

  // Populate form with video data
  useEffect(() => {
    if (videoData) {
      setTitle(videoData.title || "");
      setOldTitle(videoData.title || "");
      setDescription(videoData.description || "");
      setOldDescription(videoData.description || "");
      setTags(videoData.tags || []);
      setOldTags(videoData.tags || []);
      setVisibility(videoData.visibility || "private");
      setOldVisibility(videoData.visibility || "private");
      const publishedTime = Date.parse(videoData.published_at || "");
      const isScheduled = Number.isFinite(publishedTime) && publishedTime > Date.now();
      const publicationDate = isScheduled ? localDateTimeValue(new Date(publishedTime)) : "";
      setScheduleUpload(isScheduled);
      setOldScheduleUpload(isScheduled);
      setScheduledAt(publicationDate);
      setOldScheduledAt(publicationDate);
      setScheduleNow(Date.now());
      const policy = ["signed", "public"].includes(videoData.playback_policy) ? videoData.playback_policy : null;
      setPlaybackPolicy(policy);
      setOldPlaybackPolicy(policy);
      setAccessError(null);
      setThumbnailUrl(getVideoThumbnail(videoData) || null);
      const initialThumbnailTime = getInitialThumbnailTime(videoData);
      savedThumbnailTime.current = initialThumbnailTime;
      setSelectedThumbnailTime(initialThumbnailTime);
      setThumbnailTimeInput(formatThumbnailPickerTime(initialThumbnailTime));
      setHasPendingVideoFrame(false);
      setIsThumbnailPickerOpen(false);

      // Set chapters
      const formattedChapters =
        videoData.chapters?.map((ch) => ({
          timestamp: formatSecondsToTimestamp(ch.startTime ?? 0),
          title: ch.title || "",
        })) || [];
      setChapters(formattedChapters);
      setOldChapters(formattedChapters);

      // Set speakers and chairs
      const peopleArray = videoData.people || [];

      const videoSpeakers = peopleArray
        .filter((p) => p.type === "1")
        .map((p) => ({ id: p.id, name: p.name, image_url: p.image_url }));

      const videoChairs = peopleArray
        .filter((p) => p.type === "0")
        .map((p) => ({ id: p.id, name: p.name, image_url: p.image_url }));

      setSpeakers(videoSpeakers);
      setOldSpeakers(JSON.parse(JSON.stringify(videoSpeakers)));
      setChairs(videoChairs);
      setOldChairs(JSON.parse(JSON.stringify(videoChairs)));

    }
  }, [videoData]);

  useEffect(() => {
    return () => {
      if (pendingThumbnailUrl) {
        URL.revokeObjectURL(pendingThumbnailUrl);
      }
    };
  }, [pendingThumbnailUrl]);

  // Check if details have been modified
  useEffect(() => {
    const titleChanged = title !== oldTitle;
    const descChanged = description !== oldDescription;
    const tagsChanged = JSON.stringify(tags) !== JSON.stringify(oldTags);
    setDetailsModified(titleChanged || descChanged || tagsChanged);
  }, [
    title,
    oldTitle,
    description,
    oldDescription,
    tags,
    oldTags,
  ]);

  const audienceModified = can(P.rolesGet) &&
    JSON.stringify(audiencePayload(roleRestriction)) !== JSON.stringify(audiencePayload(savedRestriction));
  const missingRole = audienceModified && roleRestriction.enabled && !roleRestriction.roleIds.length;
  const accessModified = audienceModified || visibility !== oldVisibility || playbackPolicy !== oldPlaybackPolicy || scheduleModified;

  const displayedThumbnailUrl = thumbnailMarkedForRemoval
    ? null
    : pendingThumbnailUrl || thumbnailUrl;
  const thumbnailModified =
    thumbnailMarkedForRemoval ||
    !!pendingThumbnailFile ||
    !!hasPendingVideoFrame;
  const [replacementMedia, setReplacementMedia] = useState<VideoData | null>(null);
  const previewMedia = replacementMedia ?? videoData;
  const videoDuration = previewMedia?.duration_seconds ?? 0;

  async function refreshReplacedVideo() {
    void refreshVideoPreview();
    for (const queryKey of [["editor-audio-tracks", videoId], ["generated-captions", videoId], ["editor-captions", videoId], ["video", videoId], ["my-videos"]]) {
      void queryClient.invalidateQueries({ queryKey });
    }
    try {
      const media = await fetchFn<VideoData>({
        route: `api/videos/${videoId}`,
        options: { headers: myHeaders.current, cache: "no-store" },
      });
      setReplacementMedia(media);
      setThumbnailUrl(getVideoThumbnail(media) || null);
      savedThumbnailTime.current = getInitialThumbnailTime(media);
      setSelectedThumbnailTime(savedThumbnailTime.current);
      setThumbnailTimeInput(formatThumbnailPickerTime(savedThumbnailTime.current));
      setHasPendingVideoFrame(false);
    } catch {
      setError(t("editorPreviewUnavailable"));
    }
  }

  const maxThumbnailTime = videoDuration > 0 ? Math.max(videoDuration - 0.1, 0) : 0;
  const canChooseVideoFrame = !!videoData?.id && videoDuration > 0;

  const fetchUpdatedThumbnail = async () => {
    const updatedVideo = await fetchFn<VideoData>({
      route: `api/videos/${videoId}`,
      options: { method: "GET", headers: myHeaders.current, cache: "no-store" },
    });
    if (!updatedVideo) throw new Error("Failed to refresh video thumbnail.");
    await refreshVideoPreview();
    return getVideoThumbnail(updatedVideo) || null;
  };

  const uploadThumbnail = async (file: File) => {
    if (!videoId) return;

    setIsUploadingThumbnail(true);
    setError(null);

    try {
      const headers = new Headers();
      headers.append("Authorization", `Bearer ${getToken()}`);

      const formData = new FormData();
      formData.append("file", file);

      const response = await fetchFn<{
        success: boolean;
        video?: { thumbnail_url?: string | null };
      }>({
        route: `api/video-moderation/${videoId}/thumbnail`,
        options: {
          method: "POST",
          headers,
          body: formData,
        },
      });

      if (!response?.success) {
        setError(t("editorThumbnailFailed"));
        return;
      }

      const clearedSettings = await fetchFn<{ success: boolean }>({
        route: `api/video-moderation/video-details/${videoId}`,
        options: {
          method: "PATCH",
          headers: myHeaders.current,
          body: JSON.stringify({ time: null }),
        },
      });
      if (!clearedSettings?.success) {
        throw new Error("Failed to clear previous thumbnail settings.");
      }
      savedThumbnailTime.current = clampThumbnailTime(videoDuration / 2, videoDuration);
      const nextThumbnailUrl = await fetchUpdatedThumbnail();
      setThumbnailUrl(nextThumbnailUrl);
      setPendingThumbnailFile(null);
      setPendingThumbnailUrl(null);
      setHasPendingVideoFrame(false);
      setThumbnailMarkedForRemoval(false);
      setIsThumbnailPickerOpen(false);
    } catch (err) {
      console.error("Error uploading video thumbnail:", err);
      setError(t("editorThumbnailFailed"));
    } finally {
      setIsUploadingThumbnail(false);
      if (thumbnailInputRef.current) {
        thumbnailInputRef.current.value = "";
      }
    }
  };

  const resetThumbnailSelection = () => {
    setPendingThumbnailFile(null);
    setPendingThumbnailUrl(null);
    setHasPendingVideoFrame(false);
    setThumbnailMarkedForRemoval(false);
    const initialThumbnailTime = savedThumbnailTime.current;
    setSelectedThumbnailTime(initialThumbnailTime);
    setThumbnailTimeInput(formatThumbnailPickerTime(initialThumbnailTime));
    setIsThumbnailPickerOpen(false);
    if (thumbnailInputRef.current) {
      thumbnailInputRef.current.value = "";
    }
  };

  const selectThumbnailFile = (file: File) => {
    if (isUploadingThumbnail || isRemovingThumbnail) return;
    if (!isThumbnailImage(file)) { setError(t("imageFormatsHint")); return; }

    setPendingThumbnailFile(file);
    setPendingThumbnailUrl((previousUrl) => {
      if (previousUrl) {
        URL.revokeObjectURL(previousUrl);
      }
      return URL.createObjectURL(file);
    });
    setHasPendingVideoFrame(false);
    setThumbnailMarkedForRemoval(false);
    setIsThumbnailPickerOpen(false);
  };

  const handleToggleThumbnailPicker = () => {
    if (!canChooseVideoFrame) return;

    setThumbnailMarkedForRemoval(false);
    setPendingThumbnailFile(null);
    setPendingThumbnailUrl(null);
    if (thumbnailInputRef.current) {
      thumbnailInputRef.current.value = "";
    }

    const open = !isThumbnailPickerOpen;
    setIsThumbnailPickerOpen(open);
    setHasPendingVideoFrame(open);
    if (open) {
      setSelectedThumbnailTime(savedThumbnailTime.current);
      setThumbnailTimeInput(formatThumbnailPickerTime(savedThumbnailTime.current));
    }
  };

  const applyThumbnailTime = (nextTime: number) => {
    const clampedTime = clampThumbnailTime(nextTime, videoDuration);
    setSelectedThumbnailTime(clampedTime);
    setThumbnailTimeInput(formatThumbnailPickerTime(clampedTime));

    setHasPendingVideoFrame(true);
  };

  const handleThumbnailTimeChange = (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    applyThumbnailTime(Number(e.target.value));
  };

  const handleThumbnailTimeInputChange = (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    setThumbnailTimeInput(e.target.value);
  };

  const commitThumbnailTimeInput = () => {
    const parsedValue = parseThumbnailPickerInput(thumbnailTimeInput);
    if (parsedValue === null) {
      setThumbnailTimeInput(formatThumbnailPickerTime(selectedThumbnailTime));
      return;
    }

    applyThumbnailTime(parsedValue);
  };

  const handleSaveGeneratedThumbnail = async () => {
    if (!videoId || !hasPendingVideoFrame) return;

    setIsUploadingThumbnail(true);
    setError(null);

    try {
      const response = await fetchFn<{ success: boolean }>({
        route: `api/video-moderation/video-details/${videoId}`,
        options: {
          method: "PATCH",
          headers: myHeaders.current,
          body: JSON.stringify({
            time: clampThumbnailTime(selectedThumbnailTime, videoDuration),
          }),
        },
      });

      if (!response?.success) {
        setError(t("editorThumbnailFailed"));
        return;
      }

      savedThumbnailTime.current = clampThumbnailTime(selectedThumbnailTime, videoDuration);
      setThumbnailUrl(await fetchUpdatedThumbnail());
      setHasPendingVideoFrame(false);
      setPendingThumbnailFile(null);
      setPendingThumbnailUrl(null);
      setThumbnailMarkedForRemoval(false);
      setIsThumbnailPickerOpen(false);
    } catch (err) {
      console.error("Error saving generated thumbnail:", err);
      setError(t("editorThumbnailFailed"));
    } finally {
      setIsUploadingThumbnail(false);
    }
  };

  const handleSaveThumbnail = async () => {
    if (!videoId) return;

    if (thumbnailMarkedForRemoval) {
      setIsRemovingThumbnail(true);
      setError(null);

      try {
        const headers = new Headers();
        headers.append("Authorization", `Bearer ${getToken()}`);
        headers.append("Content-Type", "application/json");

        const response = await fetchFn<{ success: boolean }>({
          route: `api/video-moderation/video-details/${videoId}`,
          options: {
            method: "PATCH",
            headers,
            body: JSON.stringify({
              time: null,
            }),
          },
        });

        if (!response?.success) {
          setError(t("editorThumbnailFailed"));
          return;
        }

        savedThumbnailTime.current = clampThumbnailTime(videoDuration / 2, videoDuration);
        setThumbnailUrl(await fetchUpdatedThumbnail());
        resetThumbnailSelection();
      } catch (err) {
        console.error("Error removing video thumbnail:", err);
        setError(t("editorThumbnailFailed"));
      } finally {
        setIsRemovingThumbnail(false);
      }

      return;
    }

    if (hasPendingVideoFrame) {
      await handleSaveGeneratedThumbnail();
      return;
    }

    if (!pendingThumbnailFile) return;

    await uploadThumbnail(pendingThumbnailFile);
  };

  const handleRemoveThumbnail = () => {
    if (!thumbnailUrl && !pendingThumbnailFile) return;

    if (pendingThumbnailFile) {
      resetThumbnailSelection();
      return;
    }

    setPendingThumbnailFile(null);
    setPendingThumbnailUrl(null);
    setHasPendingVideoFrame(false);
    setThumbnailMarkedForRemoval(true);
    setIsThumbnailPickerOpen(false);
    if (thumbnailInputRef.current) {
      thumbnailInputRef.current.value = "";
    }
  };


  // Captions load independently of the video form and its cached metadata.
  const captionTracks = useGeneratedCaptions(videoId, token);
  const generatedTrack = captionTracks.data?.find(track => captionLanguage === `track:${track.id}`);
  const isGenerated = captionLanguage.startsWith("track:");
  const captionQuery = useEditorCaptions(videoId, captionLanguage, token);
  const published = usePublishedCaptions(activeTab === "captions" ? videoId : null, previewRevision);
  const captionLanguageOptions = useMemo(() => {
    const ready = new Set(published?.map(track => captionLanguageName(languageNames, track.language, track.name)));
    if (captionQuery.data?.status === "available") {
      ready.add(captionLanguageName(languageNames, generatedTrack?.language ?? captionLanguage, generatedTrack?.name));
    }
    const completion = (name: string) => ready.has(name) ? t("quizRequirementComplete") : null;
    const options = CAPTION_LANGUAGES.map(lang => {
      const label = captionLanguageName(languageNames, lang.code, lang.name);
      return { value: lang.code, label, completionLabel: completion(label) };
    });
    const known = new Set(options.map(option => option.label));
    for (const track of captionTracks.data ?? []) {
      const label = captionLanguageName(languageNames, track.language, track.name);
      if (!known.has(label)) {
        options.push({ value: `track:${track.id}`, label, completionLabel: completion(label) });
        known.add(label);
      }
    }
    return options.sort((a, b) => a.label.localeCompare(b.label, languageNames.resolvedOptions().locale));
  }, [captionTracks.data, published, captionQuery.data, captionLanguage, generatedTrack, languageNames, t]);
  const captionLabel = captionLanguageName(languageNames,
    isGenerated ? generatedTrack?.language ?? "und" : captionLanguage, generatedTrack?.name);
  const [timelineMedia, setTimelineMedia] = useState<HTMLVideoElement | null>(null);
  useDraftCaptionTrack(activeTab === "captions" && (captionStatus === "available" || captionsModified) ? timelineMedia : null, generatedTrack?.language ?? captionLanguage, captionLabel, captions);
  function previewCue(seconds: number) {
    if (!timelineMedia) return;
    timelineMedia.currentTime = seconds;
    void timelineMedia.play().catch(() => { /* The player controls remain available. */ });
  }
  useEffect(() => {
    if (captionQuery.isError) {
      setCaptionStatus("error");
    } else if (captionQuery.data) {
      setCaptionStatus(captionQuery.data.status);
      setCaptions(captionQuery.data.text);
      setOldCaptions(captionQuery.data.text);
      setCaptionsModified(false);
    } else {
      setCaptionStatus("loading");
      setCaptions("");
      setOldCaptions("");
      setCaptionsModified(false);
    }
  }, [captionQuery.data, captionQuery.isError]);

  const captionKey = JSON.stringify([videoId, captionLanguage]);
  const manualCaptionsOpen = manualCaptionKey === captionKey && captionStatus === "not_available";
  const canGenerateCaptions = !isGenerated && (captionStatus === "not_available" || captionStatus === "available");
  const startCaptionDraft = (vtt?: string) => {
    setManualCaptionKey(captionKey);
    handleCaptionsChange(vtt ?? writeCaptions(appendCaption(readCaptions(""))));
  };

  // The AI endpoint returns a draft. Only Save replaces the language track.
  const handleGenerateCaptions = async () => {
    if (!videoId || !canGenerateCaptions || isSavingCaptions || isDeletingCaptions) return;

    const selectedLang = CAPTION_LANGUAGES.find(
      (l) => l.code === captionLanguage
    );
    if (!selectedLang) return;

    if (captionsModified && !window.confirm(t("qeDiscard"))) return;
    setIsGeneratingCaptionDraft(true);
    setCaptionStatus("generating");

    try {
      const response = await fetchApiResponse(
        `${env.apiBaseUrl || ""}/api/video-moderation/subtitle/autogenerate/${videoId}?lang=${captionLanguage}&name=${encodeURIComponent(selectedLang.name)}`,
        {
          method: "GET",
          cache: "no-store",
          headers: myHeaders.current,
        }
      );

      if (response.ok) {
        const vttText = await response.text();
        const doc = readCaptions(vttText);
        if (!doc.readable || !doc.blocks.some(block => typeof block.content !== "string")) throw new Error("Invalid caption response");
        setCaptions(vttText);
        // Generation returns a draft; only a successful save updates oldCaptions.
        setCaptionStatus("available");
        setCaptionsModified(true);
      } else {
        setError(t("videoGenerateCaptionsFailed"));
        setCaptionStatus(captionStatus);
      }
    } catch (err) {
      console.error("Error generating captions:", err);
      setError(t("videoGenerateCaptionsFailed"));
      setCaptionStatus(captionStatus);
    } finally {
      setIsGeneratingCaptionDraft(false);
    }
  };

  // ─── AI generation for title, description, tags ───────────────────────────
  const handleGenerateWithAI = async (type: "title" | "description" | "tags") => {
    if (!videoId) return;

    const setLoading =
      type === "title"
        ? setIsGeneratingTitle
        : type === "description"
        ? setIsGeneratingDescription
        : setIsGeneratingTags;

    setLoading(true);
    try {
      const response = await fetchApiResponse(
        `${env.apiBaseUrl || ""}/api/video-moderation/details/autogenerate/${videoId}?type=${type}`,
        {
          method: "GET",
          headers: myHeaders.current,
        }
      );

      if (!response.ok) {
        setError(t("editorGenerateRequiresEnglish"));
        return;
      }

      const data = await response.json();

      if (type === "title") {
        setTitle(data.result as string);
      } else if (type === "description") {
        setDescription(data.result as string);
      } else {
        // tags — result is an array
        const generated = data.result as string[];
        setTags(Array.from(new Set([...generated])));
      }
    } catch (err) {
      console.error(`Error generating ${type}:`, err);
      setError(t("editorGenerateFailed"));
    } finally {
      setLoading(false);
    }
  };
  // ─────────────────────────────────────────────────────────────────────────

  function discardCaptions() {
    setCaptions(oldCaptions);
    setCaptionsModified(false);
    setCaptionStatus(oldCaptions ? "available" : "not_available");
    setManualCaptionKey(null);
  }

  function discardContributors() {
    setSpeakers(oldSpeakers);
    setChairs(oldChairs);
    setSpeakersOrChairsModified(false);
  }

  function discardDetails() {
    setTitle(oldTitle);
    setDescription(oldDescription);
    setTags(oldTags);
    setTagInput("");
  }

  function discardAccess() {
    setVisibility(oldVisibility);
    setPlaybackPolicy(oldPlaybackPolicy);
    setScheduleUpload(oldScheduleUpload);
    setScheduledAt(oldScheduledAt);
    setAccessError(null);
    setRoleRestriction(savedRestriction);
  }

  const handleSaveCaptions = async () => {
    if (!videoId || !captionsValid) return;

    const selectedLang = CAPTION_LANGUAGES.find(
      (l) => l.code === captionLanguage
    );
    if (!selectedLang) return;

    setIsSavingCaptions(true);
    try {
      const response = await fetchApiResponse(
        `${env.apiBaseUrl || ""}/api/video-moderation/subtitle/replacev2/${videoId}?lang=${captionLanguage}&name=${selectedLang.name}`,
        {
          method: "POST",
          headers: myHeaders.current,
          body: JSON.stringify({ vtt: captions }),
        }
      );

      if (response.ok) {
        queryClient.setQueryData(["editor-captions", videoId, captionLanguage, token], { status: "available", text: captions });
        await queryClient.invalidateQueries({ queryKey: ["generated-captions", videoId] });
        await refreshVideoPreview();
        setCaptionStatus("available");
        setManualCaptionKey(null);
        setOldCaptions(captions);
        setCaptionsModified(false);
      } else if (response.status === 502) {
        setError(t("editorTrackNotReady"));
      } else if (response.status === 404) {
        setError(t("videoNotFound"));
      } else {
        setError(t("captionsSaveFailed"));
      }
    } catch (err) {
      console.error("Error saving captions:", err);
      setError(t("captionsSaveFailed"));
    } finally {
      setIsSavingCaptions(false);
    }
  };

  // Delete captions
  const handleDeleteCaptions = async () => {
    if (!videoId) return;

    const confirmDelete = window.confirm(
      `${t("delete")} — ${t("captions")} (${captionLabel})?`
    );
    if (!confirmDelete) return;

    setIsDeletingCaptions(true);
    try {
      const response = await fetchApiResponse(
        `${env.apiBaseUrl || ""}/api/video-moderation/subtitle/${videoId}?${captionQueryString(captionLanguage)}`,
        {
          method: "DELETE",
          headers: myHeaders.current,
        }
      );

      if (response.ok) {
        setManualCaptionKey(null);
        setCaptions("");
        setOldCaptions("");
        setCaptionStatus("not_available");
        setCaptionsModified(false);
        queryClient.setQueryData(["editor-captions", videoId, captionLanguage, token], { status: "not_available", text: "" });
        if (isGenerated) setCaptionLanguage("en");
        await queryClient.invalidateQueries({ queryKey: ["generated-captions", videoId] });
        await refreshVideoPreview();
      } else {
        setError(t("captionsDeleteFailed"));
      }
    } catch (err) {
      console.error("Error deleting captions:", err);
      setError(t("captionsDeleteFailed"));
    } finally {
      setIsDeletingCaptions(false);
    }
  };

  // Handle caption text change
  const handleCaptionsChange = (newValue: string) => {
    setCaptions(newValue);
    setCaptionsModified(newValue !== oldCaptions);
  };

  const checkContributorsEqual = (
    oldList: Contributor[],
    newList: Contributor[]
  ): boolean => {
    if (oldList.length !== newList.length) return false;
    const oldIds = oldList.map((c) => c.id).sort();
    const newIds = newList.map((c) => c.id).sort();
    return JSON.stringify(oldIds) === JSON.stringify(newIds);
  };

  const updateContributorsModified = (
    newSpeakers: Contributor[],
    newChairs: Contributor[]
  ) => {
    const speakersEqual = checkContributorsEqual(oldSpeakers, newSpeakers);
    const chairsEqual = checkContributorsEqual(oldChairs, newChairs);
    setSpeakersOrChairsModified(!speakersEqual || !chairsEqual);
  };

  const handleContributorAdd = (params: {
    type?: boolean;
    new: Contributor;
  }) => {
    if (!params.type) {
      const newSpeakers = [...speakers, params.new];
      setSpeakers(newSpeakers);
      updateContributorsModified(newSpeakers, chairs);
    } else {
      const newChairs = [...chairs, params.new];
      setChairs(newChairs);
      updateContributorsModified(speakers, newChairs);
    }
  };

  const handleContributorRemove = (params: { type?: boolean; id: string }) => {
    if (!params.type) {
      const filtered = speakers.filter((c) => c.id !== params.id);
      setSpeakers(filtered);
      updateContributorsModified(filtered, chairs);
    } else {
      const filtered = chairs.filter((c) => c.id !== params.id);
      setChairs(filtered);
      updateContributorsModified(speakers, filtered);
    }
  };

  // Save speakers and chairs
  const handleSaveContributors = async () => {
    if (!videoId) return;

    setIsSavingContributors(true);
    try {
      const response = await fetchFn<{ success: boolean }>({
        route: `api/video-moderation/video-details/${videoId}`,
        options: {
          method: "PATCH",
          headers: myHeaders.current,
          body: JSON.stringify({
            speakers: speakers.map((s) => s.id),
            chairs: chairs.map((c) => c.id),
          }),
        },
      });

      if (response?.success) {
        await refreshVideoPreview();
        setOldSpeakers([...speakers]);
        setOldChairs([...chairs]);
        setSpeakersOrChairsModified(false);
      } else {
        setError(t("contributorsSaveFailed"));
      }
    } catch (err) {
      console.error("Error saving contributors:", err);
      setError(t("contributorsSaveFailed"));
    } finally {
      setIsSavingContributors(false);
    }
  };

  // Save chapters
  const handleSaveChapters = async () => {
    if (!videoId) return;

    setIsSavingChapters(true);
    try {
      const chaptersPayload = chapters.map((ch) => ({
        title: ch.title,
        startTime: chapterStartSeconds(ch.timestamp),
      }));

      const response = await fetchFn<{ success: boolean }>({
        route: `api/video-moderation/video-details/${videoId}`,
        options: {
          method: "PATCH",
          headers: myHeaders.current,
          body: JSON.stringify({ chapters: chaptersPayload }),
        },
      });

      if (response?.success) {
        await refreshVideoPreview();
        setOldChapters([...chapters]);
      } else {
        setError(t("chaptersSaveFailed"));
      }
    } catch (err) {
      console.error("Error saving chapters:", err);
      setError(t("chaptersSaveFailed"));
    } finally {
      setIsSavingChapters(false);
    }
  };

  // Handle language change
  const handleCaptionLanguageChange = (newLang: string) => {
    setManualCaptionKey(null);
    setCaptionLanguage(newLang);
  };

  const handleRegenerateChapters = async () => {
    if (!videoId) return;

    setIsGeneratingChapters(true);
    try {
      const response = (await fetchFn({
        route: "api/video-moderation/generate-chapters",
        options: {
          method: "POST",
          headers: myHeaders.current,
          body: JSON.stringify({
            videoId: videoId,
            languageCode: generatedTrack?.language ?? captionLanguage,
          }),
        },
      })) as GenerateChaptersResponse | null;

      if (response?.chapters) {
        const formattedChapters: Chapter[] = response.chapters.map((ch) => ({
          timestamp: formatSecondsToTimestamp(ch.startTime),
          title: ch.title,
        }));
        setChapters(formattedChapters);
      }
    } catch (err) {
      console.error("Error generating chapters:", err);
      setError(t("chaptersGenerateFailed"));
    } finally {
      setIsGeneratingChapters(false);
    }
  };

  const handleTagKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      e.preventDefault();
      setTags((prev) => appendTags(prev, tagInput));
      setTagInput("");
    }
  };

  const removeTag = (tagToRemove: string) => {
    setTags(tags.filter((tag) => tag !== tagToRemove));
  };

  const addChapter = () => {
    setChapters([...chapters, { timestamp: "00:00:00", title: "" }]);
  };

  const updateChapter = (
    index: number,
    field: keyof Chapter,
    value: string
  ) => {
    setChapters(current => current.map((chapter, i) =>
      i === index ? { ...chapter, [field]: value } : chapter
    ));
  };

  const removeChapter = (index: number) => {
    setChapters(chapters.filter((_, i) => i !== index));
  };

  // Save video details
  const handleSaveDetails = async () => {
    if (!videoId) return;

    setIsSavingDetails(true);
    try {
      const response = await fetchFn<{ success: boolean }>({
        route: `api/video-moderation/video-details/${videoId}`,
        options: {
          method: "PATCH",
          headers: myHeaders.current,
          body: JSON.stringify({
            title,
            description,
            tags,
          }),
        },
      });

      if (response?.success) {
        await refreshVideoPreview();
        setOldTitle(title);
        setOldDescription(description);
        setOldTags([...tags]);
        setDetailsModified(false);
      } else {
        setError(t("videoDetailsSaveFailed"));
      }
    } catch (err) {
      console.error("Error saving video:", err);
      setError(t("videoDetailsSaveFailed"));
    } finally {
      setIsSavingDetails(false);
    }
  };

  // Each setting has its own endpoint. Keep successful baselines even if the
  // other request fails, so retrying only sends the remaining change.
  const handleSaveAccess = async () => {
    if (!videoId || !videoData || !accessModified || missingRole || accessSavePending.current) return;
    const now = Date.now();
    setScheduleNow(now);
    if (scheduleModified && scheduleUpload && (!Number.isFinite(scheduledTime) || scheduledTime <= now)) {
      setAccessError(t("uploadScheduleInvalid"));
      return;
    }
    accessSavePending.current = true;
    setIsSavingAccess(true);
    setAccessError(null);
    let changed = false;
    const savePlaybackPolicy = async () => {
      if (!playbackPolicy || playbackPolicy === oldPlaybackPolicy) return;
      const response = await fetchFn<{ id: string; playback_policy: PlaybackPolicy; mux_playback_id: string }>({
        route: `api/video-moderation/${videoId}/playback-policy`,
        options: {
          method: "PATCH",
          headers: myHeaders.current,
          body: JSON.stringify({ playback_policy: playbackPolicy }),
        },
      });
      if (response?.id !== videoId || response.playback_policy !== playbackPolicy || !response.mux_playback_id) {
        throw new Error("Invalid playback policy response");
      }
      setOldPlaybackPolicy(response.playback_policy);
      setPlaybackPolicy(response.playback_policy);
      changed = true;
    };
    try {
      // Revoke a public playback ID before restricting the audience.
      if (playbackPolicy === "signed") await savePlaybackPolicy();
      if (audienceModified || visibility !== oldVisibility || scheduleModified) {
        const response = await fetchFn<{ success: boolean }>({
          route: `api/video-moderation/video-details/${videoId}`,
          options: {
            method: "PATCH",
            headers: myHeaders.current,
            body: JSON.stringify({
              ...(visibility !== oldVisibility || scheduleModified ? { visibility } : {}),
              ...(audienceModified ? audiencePayload(roleRestriction) : {}),
              ...(scheduleModified ? {
                published_at: scheduleUpload ? new Date(scheduledTime).toISOString() : new Date().toISOString(),
              } : {}),
            }),
          },
        });
        if (!response?.success) throw new Error("Visibility update failed");
        setOldVisibility(visibility);
        setOldScheduleUpload(scheduleUpload);
        setOldScheduledAt(scheduledAt);
        if (audienceModified) setSavedRestriction(roleRestriction);
        void queryClient.invalidateQueries({ queryKey: ["my-videos"] });
        changed = true;
      }
      if (playbackPolicy === "public") await savePlaybackPolicy();
    } catch {
      setAccessError(t("uploadInitialSaveFailed"));
    } finally {
      try {
        if (changed) await refreshVideoPreview();
      } finally {
        accessSavePending.current = false;
        setIsSavingAccess(false);
      }
    }
  };

  // Remove theater button
  useEffect(() => {
    if (videoData) {
      window.dispatchEvent(
        new CustomEvent("theater-disable", { bubbles: true, composed: true })
      );
    }
  }, [videoData]);

  // Handle missing videoId
  if (!videoId) {
    return (
      <main className={`uploadMain ${statusStyles.page}`}>
        <Sidebar />
        <div className="uploadSide max-w-full! w-full">
          <h1>{t("videoEditTitle")}</h1>
          <div className="errorBanner">
            <p>{t("videoMissingId")}</p>
          </div>
          <button
            type="button"
            className="cancelBtn mt-4 editorAction"
            onClick={() => navigate("/my-videos")}
          >
            {ChannelMenuSVG}
            {t("navMyVideos")}
          </button>
        </div>
      </main>
    );
  }

  // Handle video not found
  if (isVideoError) {
    return (
      <main className={`uploadMain ${statusStyles.page}`}>
        <Sidebar />
        <div className="uploadSide max-w-full! w-full">
          <h1>{t("videoEditTitle")}</h1>
          <div className="errorBanner">
            <p>{t("videoNotFoundOrNoPermission")}</p>
          </div>
          <button
            type="button"
            className="cancelBtn mt-4 editorAction"
            onClick={() => navigate("/my-videos")}
          >
            {ChannelMenuSVG}
            {t("navMyVideos")}
          </button>
        </div>
      </main>
    );
  }

  const timelinePreview = (
    <aside className="timelineVideoPreview" aria-label={t("editorVideoPreview")}>
      <VideoEditorPreview poster={thumbnailUrl}
        revision={previewRevision} isVideoLoading={isVideoLoading} videoData={previewMedia}
        title={title} chapters={chapters} onMediaChange={setTimelineMedia} />
    </aside>
  );
  return (
    <main className={`uploadMain ${statusStyles.page}`}>
      <Sidebar />
      <div className="uploadSide max-w-full! w-full">
        <EditorHeader
          kind="video"
          id={videoId}
          resourceTitle={videoData?.title ?? title}
          heading={t("videoEditTitle")}
          disabled={!videoData || isVideoLoading}
        />
        {!isVideoLoading && <VideoEditorTabs active={activeTab} onChange={setActiveTab} />}

        {/* Error Message */}
        {error && (
          <div className="errorBanner">
            <p>{error}</p>
            <button
              type="button"
              onClick={() => setError(null)}
              className="dismissErrorBtn"
            >
              ×
            </button>
          </div>
        )}

        {isVideoLoading ? (
          <div key="editor-loading" className="loadingContainer" role="status">
            <span className="uploadSpinner" aria-hidden="true" />
            <p>{t("videoLoadingData")}</p>
          </div>
        ) : (
          <div className="videoEditorPanels">
              <div className="videoDetailsForm videoEditorPreviewPanel" role="tabpanel" id="video-editor-panel-preview"
                aria-labelledby="video-editor-tab-preview" hidden={activeTab !== "preview"}>
                {activeTab === "preview" && <VideoEditorPreview
                  poster={thumbnailUrl}
                  revision={previewRevision}
                  isVideoLoading={isVideoLoading}
                  videoData={previewMedia}
                  title={title}
                  chapters={chapters}
                />}
                {videoData && (
                  <section className="editSection" aria-labelledby="video-file-heading">
                    <VideoSectionHeading id="video-file-heading" icon={ChannelMenuSVG}>{t("editorVideoFile")}</VideoSectionHeading>
                    <ReplaceVideoFile videoId={videoId} title={videoData.title} token={token}
                      onCompleted={refreshReplacedVideo} />
                    <p className="formHint">{t("replaceVideoFileHint")}</p>
                  </section>
                )}
              </div>
              <div className="videoDetailsForm" role="tabpanel" id="video-editor-panel-details"
                aria-labelledby="video-editor-tab-details" hidden={activeTab !== "details"}>
                {/* Video Details Section */}
                <ThumbnailDropZone className="editSection" onFileSelect={selectThumbnailFile} disabled={isUploadingThumbnail || isRemovingThumbnail}>
                  <VideoSectionHeading icon={PostImageSVG}>{t("thumbnail")}</VideoSectionHeading>

                  <input
                    type="file"
                    ref={thumbnailInputRef}
                    accept="image/*"
                    onChange={event => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ""; if (file) selectThumbnailFile(file); }}
                    hidden
                  />
                  {!isThumbnailPickerOpen && (
                    <div className="thumbnailSettingsPreview">
                      {displayedThumbnailUrl ? (
                        <ThumbnailImage src={displayedThumbnailUrl} alt={t("thumbnail")} className="thumbnailPickerImage" />
                      ) : (
                        <div className="thumbnailSettingsEmpty">
                          {UploadSVG}
                          <span>{t("selectThumbnailImage")}</span>
                        </div>
                      )}
                    </div>
                  )}
                  <div className="thumbnailSourceActions">
                    <div className="thumbnailSourceHeading">
                      <button
                        type="button"
                        className="saveCaptionsBtn thumbnailSourceButton"
                        onClick={() => thumbnailInputRef.current?.click()}
                        disabled={isUploadingThumbnail || isRemovingThumbnail}
                      >
                        {UploadSVG}
                        {t("uploadSelectFile")}
                      </button>
                      <button
                        type="button"
                        className="saveCaptionsBtn thumbnailSourceButton"
                        aria-pressed={isThumbnailPickerOpen}
                        onClick={handleToggleThumbnailPicker}
                        disabled={!canChooseVideoFrame || isUploadingThumbnail || isRemovingThumbnail}
                      >
                        {isThumbnailPickerOpen ? t("editorBackToImage") : t("editorChooseFrame")}
                      </button>
                    </div>
                    <p className="formHint thumbnailPickerHint">
                      {pendingThumbnailFile
                        ? `${pendingThumbnailFile.name} · ${(pendingThumbnailFile.size / (1024 * 1024)).toFixed(2)} MB`
                        : isThumbnailPickerOpen
                        ? t("editorChooseFrameHelp")
                        : t("imageFormatsHint")}
                    </p>
                  </div>

                  {isThumbnailPickerOpen && canChooseVideoFrame ? (
                    <div className="thumbnailPickerCard">
                      <div className="thumbnailPickerPreview">
                        {hasPendingVideoFrame && videoId ? (
                            <ThumbnailFramePreview videoId={videoId} time={selectedThumbnailTime} />
                          ) : (
                          <div className="thumbnailPickerPreviewPlaceholder">
                            <div className="uploadSpinner tiny" />
                            <span>{t("loadingVideoPreview")}</span>
                          </div>
                        )}
                      </div>

                      <div className="thumbnailPickerControls">
                        <div className="thumbnailPickerTimeRow">
                          <span>{t("thumbnail")}</span>
                          <strong>{formatThumbnailPickerTime(selectedThumbnailTime)}</strong>
                        </div>
                        <div className="thumbnailPickerTimeInputRow">
                          <label htmlFor="thumbnailFrameTime">{t("jumpToTime")}</label>
                          <input
                            id="thumbnailFrameTime"
                            type="text"
                            value={thumbnailTimeInput}
                            onChange={handleThumbnailTimeInputChange}
                            onBlur={commitThumbnailTimeInput}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                commitThumbnailTimeInput();
                              }
                            }}
                            placeholder={`00:00 ${t("uploadOr")} 00:00:00`}
                            className="thumbnailPickerTimeInput"
                          />
                        </div>
                        <div className="thumbnailPickerSliderWrap">
                          <input
                            type="range"
                            min={0}
                            max={maxThumbnailTime}
                            step={0.1}
                            value={Math.min(selectedThumbnailTime, maxThumbnailTime)}
                            onChange={handleThumbnailTimeChange}
                            className="thumbnailPickerSlider"
                          />
                        </div>
                        <div className="thumbnailPickerRangeLabels">
                          <span>00:00</span>
                          <span>{formatThumbnailPickerTime(videoDuration)}</span>
                        </div>
                      </div>
                    </div>
                  ) : null}

                  <div className="captionsActions">
                    <div className="captionsButtonGroup">
                      <button
                        type="button"
                        onClick={handleSaveThumbnail}
                        disabled={
                          !thumbnailModified ||
                          isUploadingThumbnail ||
                          isRemovingThumbnail
                        }
                        className="saveCaptionsBtn"
                      >
                        {isUploadingThumbnail || isRemovingThumbnail ? (
                          <>
                            <div className="uploadSpinner tiny" />
                            {thumbnailMarkedForRemoval
                              ? t("saving")
                              : hasPendingVideoFrame
                              ? t("saving")
                              : t("saving")}
                          </>
                        ) : (
                          hasPendingVideoFrame
                            ? t("saveThumbnail")
                            : t("saveThumbnail")
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={handleRemoveThumbnail}
                        disabled={
                          (!thumbnailUrl && !pendingThumbnailFile) ||
                          isUploadingThumbnail ||
                          isRemovingThumbnail
                        }
                        className="deleteCaptionsBtn"
                      >
                        {pendingThumbnailFile ? t("clearSelection") : t("removeThumbnail")}
                      </button>
                      {thumbnailModified && (
                        <button
                          type="button"
                          onClick={resetThumbnailSelection}
                          className="cancelBtn thumbnailCancelBtn"
                        >
                          {t("cancel")}
                        </button>
                      )}
                    </div>
                    <p className="formHint thumbnailHint">
                      {thumbnailModified ? (
                        <span className="unsavedIndicator">
                          {t("editorUnsavedChanges")}
                        </span>
                      ) : displayedThumbnailUrl ? (
                        t("editorThumbnailHelp")
                      ) : (
                        t("quizNoThumbnail")
                      )}
                    </p>
                  </div>
                </ThumbnailDropZone>

                <section className="editSection">
                  <VideoSectionHeading icon={DescriptionSVG}>{t("videoDetails")}</VideoSectionHeading>

                  <div className="formGroup">
                    <label htmlFor="videoTitle">
                      {t("title")}
                      <button
                        type="button"
                        className="generateAIBtn"
                        onClick={() => handleGenerateWithAI("title")}
                        disabled={isGeneratingTitle}
                      >
                        {isGeneratingTitle ? (
                          <><div className="uploadSpinner tiny" />{t("editorGenerating")}</>
                        ) : (
                          <>{AISVG}{t("editorGenerateAI")}</>
                        )}
                      </button>
                    </label>
                    <input
                      type="text"
                      id="videoTitle"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder={t("enterVideoTitle")}
                      maxLength={100}
                    />
                    <span className="charCount">{title.length}/100</span>
                  </div>

                  <div className="formGroup">
                    <label htmlFor="videoDescription">
                      {t("description")}
                      <button
                        type="button"
                        className="generateAIBtn"
                        onClick={() => handleGenerateWithAI("description")}
                        disabled={isGeneratingDescription}
                      >
                        {isGeneratingDescription ? (
                          <><div className="uploadSpinner tiny" />{t("editorGenerating")}</>
                        ) : (
                          <>{AISVG}{t("editorGenerateAI")}</>
                        )}
                      </button>
                    </label>
                    <textarea
                      id="videoDescription"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder={t("enterVideoDescription")}
                      rows={5}
                      maxLength={5000}
                    />
                    <span className="charCount">{description.length}/5000</span>
                  </div>

                  <div className="formGroup">
                    <label htmlFor="videoTags">
                      {t("tags")}
                      <button
                        type="button"
                        className="generateAIBtn"
                        onClick={() => handleGenerateWithAI("tags")}
                        disabled={isGeneratingTags}
                      >
                        {isGeneratingTags ? (
                          <><div className="uploadSpinner tiny" />{t("editorGenerating")}</>
                        ) : (
                          <>{AISVG}{t("editorGenerateAI")}</>
                        )}
                      </button>
                    </label>
                    <div className="tagsContainer">
                      {tags.map((tag) => (
                        <span key={tag} className="tag">
                          {tag}
                          <button
                            type="button"
                            className="removeTagBtn"
                            onClick={() => removeTag(tag)}
                          >
                            ×
                          </button>
                        </span>
                      ))}
                      <input
                        type="text"
                        id="videoTags"
                        value={tagInput}
                        onChange={(e) => setTagInput(e.target.value)}
                        onKeyDown={handleTagKeyDown}
                        placeholder={t("pressEnterToAddTags")}
                      />
                    </div>
                  </div>

                  <div className="captionsActions">
                    <p className="formHint">
                      {detailsModified && (
                        <span className="unsavedIndicator">
                          {t("editorUnsavedChanges")}
                        </span>
                      )}
                    </p>
                    <div className="captionsButtonGroup">
                      {(detailsModified || !!tagInput) && <button type="button" className="cancelBtn thumbnailCancelBtn" disabled={isSavingDetails || isGeneratingTitle || isGeneratingDescription || isGeneratingTags} onClick={discardDetails}>{t("cancel")}</button>}
                      <button
                        type="button"
                        onClick={handleSaveDetails}
                        disabled={!detailsModified || isSavingDetails}
                        className="saveCaptionsBtn"
                      >
                        {isSavingDetails ? (
                          <>
                            <div className="uploadSpinner tiny" />
                            {t("saving")}
                          </>
                        ) : (
                          t("save")
                        )}
                      </button>
                    </div>
                  </div>
                </section>
              </div>
              <div className="videoDetailsForm" role="tabpanel" id="video-editor-panel-contributors"
                aria-labelledby="video-editor-tab-contributors" hidden={activeTab !== "contributors"}>
                {/* Contributors Section */}
                <section className="editSection">
                  <ContributorsHeading allowCreate={can(P.peopleManage)} token={token}
                    onAddSpeaker={person => handleContributorAdd({ new: person })}
                    onAddChair={person => handleContributorAdd({ type: true, new: person })} />

                  <div className="formGroup">
                    <ContributorSearch
                      label={t("speakersTitle")}
                      selectedContributors={speakers}
                      onAdd={(contributor) =>
                        handleContributorAdd({ new: contributor })
                      }
                      onRemove={(id) => handleContributorRemove({ id: id })}
                      placeholder={t("searchSpeakersPlaceholder")}
                    />

                    <ContributorSearch
                      label={t("chairsTitle")}
                      selectedContributors={chairs}
                      onAdd={(contributor) =>
                        handleContributorAdd({ type: true, new: contributor })
                      }
                      onRemove={(id) =>
                        handleContributorRemove({ type: true, id: id })
                      }
                      placeholder={t("searchChairsPlaceholder")}
                    />

                    <div className="captionsActions">
                      <p className="formHint">
                        {speakersOrChairsModified && (
                          <span className="unsavedIndicator">
                            {t("editorUnsavedChanges")}
                          </span>
                        )}
                      </p>

                      <div className="captionsButtonGroup">
                        {speakersOrChairsModified && <button type="button" className="cancelBtn thumbnailCancelBtn" disabled={isSavingContributors} onClick={discardContributors}>{t("cancel")}</button>}
                        <button
                          type="button"
                          onClick={handleSaveContributors}
                          disabled={
                            !speakersOrChairsModified || isSavingContributors
                          }
                          className="saveCaptionsBtn"
                        >
                          {isSavingContributors ? (
                            <>
                              <div className="uploadSpinner tiny" />
                              {t("saving")}
                            </>
                          ) : (
                            t("save")
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                </section>
              </div>
              <div className="videoDetailsForm timelinePanel" role="tabpanel" id="video-editor-panel-chapters"
                aria-labelledby="video-editor-tab-chapters" hidden={activeTab !== "chapters"}>
                {activeTab === "chapters" && timelinePreview}
                <VideoChapterEditor previewReady={!!timelineMedia} onPreview={previewCue} chapters={chapters} modified={chaptersModified} hasCaptions={captionStatus === "available"}
                  generating={isGeneratingChapters} saving={isSavingChapters} onGenerate={handleRegenerateChapters}
                  onAdd={addChapter} onEdit={updateChapter} onRemove={removeChapter} onDiscard={() => setChapters(oldChapters)} onSave={handleSaveChapters} />
              </div>
              <div className="videoDetailsForm timelinePanel" role="tabpanel" id="video-editor-panel-captions"
                aria-labelledby="video-editor-tab-captions" hidden={activeTab !== "captions"}>
                {activeTab === "captions" && timelinePreview}
                {/* Captions Section */}
                <section className="editSection">
                  <VideoSectionHeading icon={TranscriptSVG}>{t("captions")}</VideoSectionHeading>

                  <div className="formGroup">
                    <div className="captionToolbar">
                      <div className="captionToolbarControls">
                        <div className="captionsInputRow">
                          <CustomSelect
                            id="captionLanguageEdit"
                            value={captionLanguage}
                            onChange={handleCaptionLanguageChange}
                            options={captionLanguageOptions}
                            ariaLabel={t("spokenLanguage")}
                            triggerClassName="languageSelect"
                            disabled={
                              isGeneratingCaptionDraft ||
                              isSavingCaptions ||
                              isDeletingCaptions
                            }
                          />
                        </div>
                        {canGenerateCaptions && (
                          <button
                            type="button"
                            onClick={handleGenerateCaptions}
                            disabled={isSavingCaptions || isDeletingCaptions}
                            className="generateAIBtn"
                          >
                            {AISVG}{t(captionStatus === "available" ? "editorRegenerateAI" : "editorGenerateAI")}
                          </button>
                        )}
                      </div>
                    </div>

                    {captionTracks.isError && (
                      <CaptionStatusMessage
                        status="error"
                        language={t("autoGeneratedCaptions")}
                        onRetry={() => void captionTracks.refetch()}
                        retrying={captionTracks.isFetching}
                      />
                    )}
                    {!manualCaptionsOpen && <CaptionStatusMessage key={captionKey}
                      onStartDraft={isGenerated ? undefined : startCaptionDraft}
                      onRetry={() => void captionQuery.refetch()}
                      retrying={captionQuery.isFetching}
                      status={captionStatus}
                      language={captionLabel}
                    />}

                    {(captionStatus === "available" || manualCaptionsOpen) && (
                      <>
                        <CaptionCueEditor onPreview={previewCue} previewReady={!!timelineMedia} key={captionLanguage} value={captions} onChange={handleCaptionsChange}
                          readOnly={isGenerated} disabled={isSavingCaptions || isDeletingCaptions} />
                        <div className="captionsActions">
                          <p className="formHint">
                            {isGenerated ? "" : t("editorVttSupport")}
                            {captionsModified && (
                              <span className="unsavedIndicator">
                                {" "}
                                {t("editorUnsavedChanges")}
                              </span>
                            )}
                          </p>
                          <div className="captionsButtonGroup">
                            {(captionsModified || manualCaptionsOpen) && <button type="button" className="cancelBtn thumbnailCancelBtn" disabled={isSavingCaptions || isDeletingCaptions || isGeneratingCaptionDraft} onClick={discardCaptions}>{t("cancel")}</button>}
                            {!isGenerated && (
                              <button
                                type="button"
                                onClick={handleSaveCaptions}
                                disabled={!captionsValid || !captionsModified || isSavingCaptions || isDeletingCaptions}
                                className="saveCaptionsBtn"
                              >
                                {isSavingCaptions ? (
                                  <>
                                    <div className="uploadSpinner tiny" />
                                    {t("saving")}
                                  </>
                                ) : (
                                  t("save")
                                )}
                              </button>
                            )}
                            {(isGenerated || !!oldCaptions) && <button
                              type="button"
                              onClick={handleDeleteCaptions}
                              disabled={(!isGenerated && captionStatus !== "available") || isDeletingCaptions || isSavingCaptions}
                              className="deleteCaptionsBtn"
                            >
                              {isDeletingCaptions ? (
                                <>
                                  <div className="uploadSpinner tiny" />
                                  {t("editorDeleting")}
                                </>
                              ) : (
                                t("delete")
                              )}
                            </button>}
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                </section>
              </div>
              <div className="videoDetailsForm" role="tabpanel" id="video-editor-panel-dubbing"
                aria-labelledby="video-editor-tab-dubbing" hidden={activeTab !== "dubbing"}>
                {videoId && <DubbingPanel videoDuration={videoDuration} videoId={videoId} token={token} active={activeTab === "dubbing"} onChanged={refreshVideoPreview} />}
              </div>
              <div className="videoDetailsForm" role="tabpanel" id="video-editor-panel-visibility"
                aria-labelledby="video-editor-tab-visibility" hidden={activeTab !== "visibility"}>
                <div className="accessSettingsGrid">
                  <VideoVisibilityCard name="videoVisibility" value={visibility} onChange={setVisibility} disabled={isSavingAccess}>
                    <div className={statusStyles.schedule}>
                      <label className={statusStyles.scheduleToggle} htmlFor="editScheduleUpload">
                        <input
                          id="editScheduleUpload"
                          type="checkbox"
                          checked={scheduleUpload}
                          disabled={isSavingAccess}
                          onChange={event => {
                            setScheduleUpload(event.target.checked);
                            setScheduleNow(Date.now());
                            setAccessError(null);
                          }}
                        />
                        <span>{t("uploadSchedule")}</span>
                      </label>
                      {scheduleUpload && <div className={statusStyles.scheduleFields}>
                        <label htmlFor="editScheduledPublishedAt">{t("uploadScheduleDateTime")}</label>
                        <input
                          id="editScheduledPublishedAt"
                          type="datetime-local"
                          value={scheduledAt}
                          min={scheduleMinimum}
                          step={60}
                          required
                          disabled={isSavingAccess}
                          aria-invalid={scheduleInvalid}
                          aria-describedby={`editScheduleTimeHint${scheduleInvalid ? " editScheduleTimeError" : ""}`}
                          onFocus={() => setScheduleNow(Date.now())}
                          onChange={event => {
                            setScheduledAt(event.target.value);
                            setScheduleNow(Date.now());
                            setAccessError(null);
                          }}
                        />
                        <p id="editScheduleTimeHint" className="formHint">{t("uploadScheduleTimeZone", { timeZone: scheduleTimeZone })}</p>
                        {scheduleInvalid && <p id="editScheduleTimeError" className={statusStyles.scheduleError} role="status">{t("uploadScheduleInvalid")}</p>}
                      </div>}
                    </div>
                  </VideoVisibilityCard>
                  <PlaybackProtectionCard name="editPlaybackPolicy" value={playbackPolicy} onChange={setPlaybackPolicy}
                    disabled={isSavingAccess || oldPlaybackPolicy === null || roleRestriction.enabled}>
                    {can(P.rolesGet) && (
                      <RoleRestrictionSection token={token} draft={roleRestriction}
                        setDraft={setRoleRestriction} disabled={isSavingAccess || !videoData} />
                    )}
                  </PlaybackProtectionCard>
                </div>
                <div className="accessSettingsFooter">
                  {accessError && <p className="formHint" role="alert">{accessError}</p>}
                  <div className="captionsActions">
                    <p className="formHint">
                      {accessModified && <span className="unsavedIndicator">{t("editorUnsavedChanges")}</span>}
                    </p>
                    <div className="captionsButtonGroup">
                      {accessModified && <button type="button" className="cancelBtn thumbnailCancelBtn" disabled={isSavingAccess} onClick={discardAccess}>{t("cancel")}</button>}
                      <button
                        type="button"
                        onClick={handleSaveAccess}
                        disabled={!accessModified || isSavingAccess || scheduleInvalid || missingRole}
                        className="saveCaptionsBtn"
                      >
                        {isSavingAccess ? <><div className="uploadSpinner tiny" />{t("saving")}</> : t("save")}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
          </div>
        )}

        {/* Navigation Buttons */}
        <section className="editorActionRow">
          <Link to={`/video/${videoId}`} className="uploadBtn editorAction">
            <span aria-hidden="true">{PlaySVG}</span>
            {t("editorWatchVideo")}
          </Link>
        </section>
      </div>
    </main>
  );
}

export default EditVideoPage;
