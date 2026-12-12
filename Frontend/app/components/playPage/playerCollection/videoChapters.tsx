import { fetchApiResponse } from "~/API";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useId } from "react";
import { ChaptersSVG, CloseSVG, TranscriptSVG, NotesSVG } from "~/constants";
import { env } from "~/env";
import { formatDuration, getToken } from "~/functions";
import type { VideoT } from "~/types";
import ChapterCard from "./chapterCard";
import PlayerSheet from "./playerSheet";
import { useI18n } from "~/i18n";
import {
  TRANSCRIPT_EVENT,
  TRANSCRIPT_REQUEST_EVENT,
  parseVttTranscript,
  useTranscriptAvailable,
  type TranscriptCue,
  type TranscriptEventDetail,
} from "./transcript";

import NotesPanel from "../notes/notesPanel";
import type { OpenNotesDetail } from "../notes/videoNotes";
import { promptLoginRequired } from "~/components/authPrompt/promptLoginRequired";

export type PanelView = "chapters" | "transcript" | "notes";
type TranscriptStatus = "loading" | "ready" | "empty";

function findActiveChapterIndex(chapters: { startTime: number }[], seconds: number): number {
  if (!chapters.length) return -1;
  for (let index = chapters.length - 1; index >= 0; index -= 1) {
    if (seconds >= Number(chapters[index]?.startTime ?? 0)) return index;
  }
  return 0;
}

function createCueLookup(cues: TranscriptCue[]) {
  // Gaps are common. Only malformed, unordered or overlapping tracks need
  // a linear fallback when binary search misses.
  const ordered = cues.every((cue, i) => cue.startTime <= cue.endTime &&
    (i === 0 || cues[i - 1].endTime <= cue.startTime));

  return (seconds: number) => {
    let lo = 0;
    let hi = cues.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >>> 1;
      const cue = cues[mid];
      if (seconds < cue.startTime) hi = mid - 1;
      else if (seconds >= cue.endTime) lo = mid + 1;
      else return mid;
    }
    return ordered ? -1 : cues.findIndex(cue => seconds >= cue.startTime && seconds < cue.endTime);
  };
}

const TranscriptCueRow = memo(function TranscriptCueRow({
  cue,
  isActive,
  onSeek,
}: {
  cue: TranscriptCue;
  isActive: boolean;
  onSeek: (seconds: number) => void;
}) {
  return (
    <button
      type="button"
      className={`playCard chapterCard transcriptCue ${isActive ? "active" : ""}`}
      onClick={() => onSeek(cue.startTime)}
    >
      <span className="chapterStartTime transcriptTimestamp">{formatDuration(Math.floor(cue.startTime))}</span>
      <span className="transcriptText">{cue.text}</span>
    </button>
  );
});

function VideoChapters({
  props,
  onClose,
  initialView = "chapters",
  notesRequest,
}: {
  props: VideoT;
  onClose: () => void;
  initialView?: PanelView;
  notesRequest?: OpenNotesDetail;
}) {
  const { t } = useI18n();
  const chapters = useMemo(() => {
    return (props?.chapters ?? []).map((chapter) => ({
      ...chapter,
      startTime: Number(
        chapter?.startTime ?? (chapter as any)?.start_time ?? (chapter as any)?.time ?? 0,
      ),
    }));
  }, [props?.chapters]);
  const playerTimeRef = useRef(0);
  const [requestedView, setActiveView] = useState<PanelView>(initialView === "chapters" && !props.chapters?.length ? "transcript" : initialView);
  const hasTranscript = useTranscriptAvailable(props.id);
  const activeView = requestedView === "transcript" && !hasTranscript
    ? (props.chapters?.length ? "chapters" : "notes") : requestedView;
  const [transcriptCues, setTranscriptCues] = useState<TranscriptCue[]>([]);
  const [transcriptStatus, setTranscriptStatus] = useState<TranscriptStatus>("loading");
  const [transcriptLanguage, setTranscriptLanguage] = useState("en");
  const [activeChapterIndex, setActiveChapterIndex] = useState(() => findActiveChapterIndex(chapters, 0));
  const [activeCueIndex, setActiveCueIndex] = useState(-1);
  const chaptersRef = useRef(chapters);
  const findCue = useMemo(() => createCueLookup(transcriptCues), [transcriptCues]);
  const findCueRef = useRef(findCue);
  const activeViewRef = useRef<PanelView>(activeView);
  const activeChapterIndexRef = useRef(activeChapterIndex);
  const activeCueIndexRef = useRef(activeCueIndex);
  chaptersRef.current = chapters;
  findCueRef.current = findCue;
  activeViewRef.current = activeView;
  activeChapterIndexRef.current = activeChapterIndex;
  activeCueIndexRef.current = activeCueIndex;

  useEffect(() => {
    setActiveView(initialView === "chapters" && !props.chapters?.length ? "transcript" : initialView);
  }, [initialView, props.chapters?.length]);

  useEffect(() => {
    if (activeView === "chapters") {
      setActiveChapterIndex(findActiveChapterIndex(chapters, playerTimeRef.current));
    } else if (activeView === "transcript") {
      setActiveCueIndex(findCue(playerTimeRef.current));
    }
  }, [activeView, chapters, findCue]);

  useEffect(() => { if (notesRequest) setActiveView("notes"); }, [notesRequest]);

  const tabId = useId();
  const [following, setFollowing] = useState(true);
  const followingRef = useRef(true);
  const manualScrollingRef = useRef(false);
  const resumeFollowing = () => {
    manualScrollingRef.current = false;
    followingRef.current = true;
    lastActiveChapterRef.current = -1;
    lastActiveCueRef.current = -1;
    setFollowing(true);
    holderRef.current?.focus({ preventScroll: true });
  };
  const holderRef = useRef<HTMLDivElement>(null);
  const lastActiveChapterRef = useRef<number>(-1);
  const lastActiveCueRef = useRef<number>(-1);
  const transcriptLanguageRef = useRef("en");
  const fullTranscriptLanguageRef = useRef<string | null>(null);

  useEffect(() => {
    const handlePlayerTime = (event: Event) => {
      const detail = (event as CustomEvent<{ videoId?: string; seconds: number }>).detail;
      if (detail?.videoId && detail.videoId !== props.id) return;
      const seconds = Number(detail?.seconds);
      if (!Number.isFinite(seconds)) return;
      playerTimeRef.current = seconds;
      // Only trigger React renders when the active tab's chapter or transcript cue actually changes.
      if (activeViewRef.current === "chapters") {
        setActiveChapterIndex(findActiveChapterIndex(chaptersRef.current, seconds));
      } else if (activeViewRef.current === "transcript") {
        setActiveCueIndex(findCueRef.current(seconds));
      }
    };

    const handleTranscript = (event: Event) => {
      const detail = (event as CustomEvent<TranscriptEventDetail>).detail;
      if (detail?.videoId && detail.videoId !== props.id) return;
      const language = (detail?.language || "en").split("-")[0].toLowerCase();
      if (language !== transcriptLanguageRef.current) {
        transcriptLanguageRef.current = language;
        fullTranscriptLanguageRef.current = null;
        setTranscriptLanguage(language);
      }
      if (fullTranscriptLanguageRef.current === language) return;

      const cues = detail?.cues ?? [];
      setTranscriptCues(cues);
      setTranscriptStatus(cues.length > 0 ? "ready" : detail?.hasTrack ? "loading" : "empty");
    };

    window.addEventListener("player:time", handlePlayerTime);
    window.addEventListener(TRANSCRIPT_EVENT, handleTranscript);
    window.dispatchEvent(new Event(TRANSCRIPT_REQUEST_EVENT));

    return () => {
      window.removeEventListener("player:time", handlePlayerTime);
      window.removeEventListener(TRANSCRIPT_EVENT, handleTranscript);
    };
  }, [props.id]);

  useEffect(() => {
    if (activeView !== "transcript") return;

    const token = getToken();
    if (!token) return;

    const controller = new AbortController();
    const language = transcriptLanguage.split("-")[0].toLowerCase();

    const loadFullTranscript = async () => {
      try {
        const response = await fetchApiResponse(
          `${env.apiBaseUrl || ""}/api/video-moderation/subtitle/${props.id}?lang=${encodeURIComponent(language)}`,
          {
            method: "GET",
            headers: { Authorization: `Bearer ${token}` },
            signal: controller.signal,
          },
        );
        if (!response.ok) return;

        const cues = parseVttTranscript(await response.text());
        if (!cues.length || controller.signal.aborted) return;

        fullTranscriptLanguageRef.current = language;
        setTranscriptCues(cues);
        setTranscriptStatus("ready");
      } catch (error) {
        if ((error as Error).name !== "AbortError") {
          console.error("Failed to load the full transcript:", error);
        }
      }
    };

    void loadFullTranscript();
    return () => controller.abort();
  }, [activeView, props.id, transcriptLanguage]);

  useEffect(() => {
    if (activeView !== "transcript" || transcriptCues.length > 0) return;

    window.dispatchEvent(new Event(TRANSCRIPT_REQUEST_EVENT));
    const timeout = window.setTimeout(() => setTranscriptStatus("empty"), 3500);
    return () => window.clearTimeout(timeout);
  }, [activeView, transcriptCues.length]);

  const updateFollowingFromScroll = useCallback(() => {
    const holder = holderRef.current;
    const currentView = activeViewRef.current;
    if (!manualScrollingRef.current || !holder || currentView === "notes") return;
    const activeElement = holder.querySelector<HTMLElement>(
      currentView === "chapters" ? ".chapterCard.active" : ".transcriptCue.active",
    );
    const holderBounds = holder.getBoundingClientRect();
    const elementBounds = activeElement?.getBoundingClientRect();
    const visibleHeight = elementBounds
      ? Math.min(elementBounds.bottom, holderBounds.bottom) - Math.max(elementBounds.top, holderBounds.top)
      : 0;
    // A short row must fit in the viewport; a taller row may fill the viewport.
    const isVisible = !!elementBounds && visibleHeight > 0 &&
      visibleHeight >= Math.min(elementBounds.height, holderBounds.height) - 1;
    followingRef.current = isVisible;
    if (isVisible) {
      // Keep the user's position instead of aligning this same row again.
      lastActiveChapterRef.current = activeChapterIndexRef.current;
      lastActiveCueRef.current = activeCueIndexRef.current;
    }
    setFollowing(prev => prev === isVisible ? prev : isVisible);
  }, []);

  useEffect(() => {
    const sheet = holderRef.current?.closest(".playerSheet");
    const pause = (event: Event) => {
      if (event.target instanceof Element && event.target.closest(".sheetFollowButton")) return;
      if (["pointerdown", "touchstart"].includes(event.type) && event.target instanceof Element &&
        event.target.closest('[role="tab"][aria-selected="true"]')) return;
      if (event instanceof KeyboardEvent && !["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(event.key)) return;
      manualScrollingRef.current = true;
      followingRef.current = false;
      setFollowing(false);
      const holder = holderRef.current;
      if (holder) holder.scrollTo({ top: holder.scrollTop, behavior: "instant" });
      updateFollowingFromScroll();
    };
    for (const type of ["pointerdown", "touchstart", "wheel", "keydown"]) sheet?.addEventListener(type, pause, { capture: true, passive: true });
    return () => { for (const type of ["pointerdown", "touchstart", "wheel", "keydown"]) sheet?.removeEventListener(type, pause, true); };
  }, [updateFollowingFromScroll]);

  useLayoutEffect(() => {
    if (!followingRef.current) updateFollowingFromScroll();
  }, [activeView, activeChapterIndex, activeCueIndex, updateFollowingFromScroll]);

  const chaptersArray = useMemo(() => {
    return chapters.map((chapter, index) => (
      <ChapterCard
        key={`chapter-${index}`}
        props={chapter}
        isActive={index === activeChapterIndex}
      />
    ));
  }, [chapters, activeChapterIndex]);

  useLayoutEffect(() => {
    const holder = holderRef.current;
    if (!followingRef.current || !holder || activeView !== "chapters" || activeChapterIndex < 0) return;
    if (lastActiveChapterRef.current === activeChapterIndex) return;

    lastActiveChapterRef.current = activeChapterIndex;
    const activeElement = holder.querySelector<HTMLElement>(".chapterCard.active");
    if (!activeElement) return;

    manualScrollingRef.current = false;

    const holderBounds = holder.getBoundingClientRect();
    const elementBounds = activeElement.getBoundingClientRect();
    holder.scrollTo({
      top: elementBounds.top - holderBounds.top + holder.scrollTop - 15,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }, [activeChapterIndex, activeView, following]);

  useLayoutEffect(() => {
    const holder = holderRef.current;
    if (!followingRef.current || !holder || activeView !== "transcript" || activeCueIndex < 0) return;
    if (lastActiveCueRef.current === activeCueIndex) return;

    lastActiveCueRef.current = activeCueIndex;
    const activeElement = holder.querySelector<HTMLElement>(".transcriptCue.active");
    if (!activeElement) return;

    manualScrollingRef.current = false;

    const holderBounds = holder.getBoundingClientRect();
    const elementBounds = activeElement.getBoundingClientRect();
    holder.scrollTo({
      top: elementBounds.top - holderBounds.top + holder.scrollTop - 15,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }, [activeCueIndex, activeView, following]);


  const selectView = (view: PanelView) => {
    if (view === "notes" && !getToken()) {
      promptLoginRequired();
      return;
    }
    if (view === activeView) return;
    setActiveView(view);
    resumeFollowing();
    holderRef.current?.scrollTo({ top: 0 });
    if (view === "transcript") window.dispatchEvent(new Event(TRANSCRIPT_REQUEST_EVENT));
  };

  const seekTo = useCallback((seconds: number) => {
    window.dispatchEvent(new CustomEvent("player:seek", { detail: { seconds } }));
  }, []);

  return (
    <PlayerSheet label={t("inThisVideo")} className={`sideChapters ${activeView === "notes" ? "notesView" : ""}`} onClose={onClose} header={handleClose => (<>
        <span className="titleBar">
          <h2>{t("inThisVideo")}</h2>
          <button onClick={handleClose} aria-label={t("close")}>
            {CloseSVG}
          </button>
        </span>

        <span className="tagsHolder inVideoTabs">
          <span className="tags" role="tablist" aria-label={t("inThisVideo")} onKeyDown={event => {
            if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
            event.preventDefault();
            const views: PanelView[] = [...(chapters.length ? ["chapters" as const] : []), ...(hasTranscript ? ["transcript" as const] : []), "notes"];
            const index = views.indexOf(activeView);
            const view = event.key === "Home" ? views[0] : event.key === "End" ? views[views.length - 1] : views[(index + (event.key === "ArrowRight" ? 1 : -1) + views.length) % views.length];
            selectView(view);
            document.getElementById(`${tabId}-${view}`)?.focus();
          }}>
            {chapters.length > 0 && <button id={`${tabId}-chapters`} aria-controls={`${tabId}-panel`} tabIndex={activeView === "chapters" ? 0 : -1} type="button" className={activeView === "chapters" ? "whiteTag" : ""} role="tab" aria-selected={activeView === "chapters"} onClick={() => selectView("chapters")}>
              {ChaptersSVG}
              {t("chapters")}
            </button>}
            {hasTranscript && <button id={`${tabId}-transcript`} aria-controls={`${tabId}-panel`} tabIndex={activeView === "transcript" ? 0 : -1} type="button" className={activeView === "transcript" ? "whiteTag" : ""} role="tab" aria-selected={activeView === "transcript"} onClick={() => selectView("transcript")}>
              {TranscriptSVG}
              {t("transcript")}
            </button>}
            <button id={`${tabId}-notes`} aria-controls={`${tabId}-panel`} tabIndex={activeView === "notes" ? 0 : -1} type="button" className={activeView === "notes" ? "whiteTag" : ""} role="tab" aria-selected={activeView === "notes"} onClick={() => selectView("notes")}>
              {NotesSVG}{t("myNotes")}
            </button>
          </span>
        </span>
        {activeView !== "notes" && !following && <button type="button" className="sheetFollowButton" onClick={resumeFollowing}>{t("resumePlaybackFollow")}</button>}
      </>)}>

      <div className="similar" ref={holderRef} onScroll={updateFollowingFromScroll} id={`${tabId}-panel`} role="tabpanel" tabIndex={0} aria-labelledby={`${tabId}-${activeView}`}>
        {activeView === "notes" ? <NotesPanel key={props.id} videoId={props.id} duration={Number(props.duration_seconds) || 0} request={notesRequest} /> : activeView === "chapters" ? (
          <div className="holder">{chaptersArray}</div>
        ) : (
          <div className="transcriptPanel">
            {transcriptStatus === "loading" ? (
              <p className="transcriptMessage">{t("loadingTranscript")}</p>
            ) : transcriptStatus === "empty" ? (
              <p className="transcriptMessage">{t("transcriptUnavailable")}</p>
            ) : (
              <div className="transcriptList">
                {transcriptCues.map((cue, index) => (
                  <TranscriptCueRow
                    key={cue.id}
                    cue={cue}
                    isActive={index === activeCueIndex}
                    onSeek={seekTo}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </PlayerSheet>
  );
}

export default memo(VideoChapters);
