import { useTranscriptAvailable } from "./transcript";
import DefaultThumbnail from "../../../../assets/DefaultThumbnail.webp";
import { useAuthorization } from "~/authorization/authorization";
import { P } from "~/authorization/permissions";
import { ShareSVG, ArrowSVG, LikeSVG, DislikeSVG, InfoSVG, CommentSVG, AIButtonSVG, TranscriptSVG, NotesSVG } from "~/constants";
import { fetchApiResponse } from "~/API";
import { env } from "~/env";
import { formatDate, formatViews, formatDescription, getToken } from "~/functions";
import { promptLoginRequired } from "~/components/authPrompt/promptLoginRequired";
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from "react";
import type { VideoT } from "~/types";
import { Link, useLocation } from "react-router";
import ChairPopup from "./chairPopup";
import InfoPopup from "./infoPopup";
import { useI18n } from "~/i18n";

const SkeletonVideoInfo = () => (
    <div className="videoInfo">
        <span className="videoTitleHolder flex items-start justify-between">
            <span className="flex-1">
                <div className="skeleton-video-title"></div>
                <div className="skeleton-video-meta"></div>
            </span>

            <span className="functional gap-3 max-[500px]:gap-2 flex items-center ml-3 max-[800px]:ml-0">
                <div className="flex bg-(--background2) rounded-full">
                    <div className="skeleton-like-button"></div>
                    <div className="skeleton-dislike-button"></div>
                </div>
                <div className="skeleton-share-button"></div>
                <div className="skeleton-share-button"></div>
            </span>
        </span>

        <span className="mt-3 p-3.75 bg-(--background2)! flex items-center">
            <div className="skeleton-author-label"></div>
            <span className="flex items-center gap-2">
                <div className="skeleton-author-image"></div>
                <div className="skeleton-author-name"></div>
            </span>
        </span>

        <span className="mt-3 p-3.75 bg-(--background2)! flex flex-col">
            <div className="skeleton-description-title"></div>
            <div className="skeleton-description-line"></div>
            <div className="skeleton-description-line"></div>
            <div className="skeleton-description-line short"></div>
            
            <span className="tags mt-3 flex gap-2 flex-wrap">
                <div className="skeleton-tag"></div>
                <div className="skeleton-tag"></div>
                <div className="skeleton-tag"></div>
            </span>
        </span>
    </div>
);

function VideoInfo({
    props,
    isLoading,
    onOpenChapter,
    onOpenTranscript,
    onOpenNotes,
    onOpenComments,
    topAction,
    live = false,
    metadataOnly = false,
    metadata,
    titlePrefix,
}: {
    props?: VideoT,
    isLoading?: boolean,
    onOpenChapter: () => void,
    onOpenTranscript: () => void,
    onOpenNotes?: () => void,
    onOpenComments?: () => void,
    topAction?: ReactNode,
    live?: boolean,
    metadataOnly?: boolean,
    metadata?: ReactNode,
    titlePrefix?: ReactNode,
}) {
    const { t } = useI18n();
    const { can } = useAuthorization();
    const canReact = !metadataOnly && !!props?.id && can(P.videosReact);
    const ready = !!props && !live && !metadataOnly;
    const location = useLocation();
    const hasTranscript = useTranscriptAvailable(live || metadataOnly ? undefined : props?.id);

    const tagsArray = props?.tags?.map((item, index) => (
        <Link to={`/search?tag=${item}`} key={`tag${index}`} className="tag noHover">#{item}</Link>
    ))


    const [isExpanded, setIsExpanded] = useState(false);
    const [hasDescriptionOverflow, setHasDescriptionOverflow] = useState(false);
    const [areTagsExpanded, setAreTagsExpanded] = useState(false);
    const [isHoveringTags, setIsHoveringTags] = useState(false);
    const [userReaction, setUserReaction] = useState(props?.user_reaction);
    const [likeCount, setLikeCount] = useState<number>(props?.like_count ?? 0);
    const [isReacting, setIsReacting] = useState(false);
    const [isChairPopupOpen, setIsChairPopupOpen] = useState(false);
    const [isChair, setIsChair] = useState(0);
    const [isInfoPopupOpen, setIsInfoPopupOpen] = useState(false);
    const [likeAnimation, setLikeAnimation] = useState(false);
    const [dislikeAnimation, setDislikeAnimation] = useState(false);
    const [aiButtonAnimation, setAiButtonAnimation] = useState(false);
    const token = getToken();

    //REMOVE TOGGLE BUTTON FOR TAGS
    const videoTagsButton = useRef<HTMLButtonElement>(null);
    const videoTags = useRef<HTMLSpanElement>(null);
    const descriptionRef = useRef<HTMLParagraphElement>(null);

    useEffect(() => {
        const videoTagsHolder = videoTags.current;
        const videoTagsB = videoTagsButton.current;

        const handleTagsOverflow = () => {           
            if(videoTagsHolder && videoTagsB){
                if(videoTagsHolder.classList.contains("isCollapsed") && videoTagsHolder.scrollWidth <= videoTagsHolder.clientWidth)
                    videoTagsB.classList.add("displayNone");
                else
                    videoTagsB.classList.remove("displayNone");
            }
        }

        handleTagsOverflow();

        window.addEventListener("resize", handleTagsOverflow);

        return () => window.removeEventListener("resize", handleTagsOverflow);
    }, [props?.tags]);
    //

    useEffect(() => {
        const descriptionElement = descriptionRef.current;
        if (!descriptionElement) return;

        const handleDescriptionOverflow = () => {
            if (isExpanded) return;

            const hasOverflow = descriptionElement.scrollHeight > descriptionElement.clientHeight + 1;
            setHasDescriptionOverflow(hasOverflow);
        };

        handleDescriptionOverflow();

        const resizeObserver = typeof ResizeObserver !== "undefined"
            ? new ResizeObserver(handleDescriptionOverflow)
            : null;

        resizeObserver?.observe(descriptionElement);
        window.addEventListener("resize", handleDescriptionOverflow);

        return () => {
            resizeObserver?.disconnect();
            window.removeEventListener("resize", handleDescriptionOverflow);
        };
    }, [props?.description, isExpanded]);

    const isClickOnTag = (target: EventTarget | null) => {
        if (!(target instanceof HTMLElement)) return false;
        return !!target.closest(".noHover");
    };

    const toggleLike = async () => {
        const token = getToken();
        if (!token) {
            promptLoginRequired();
            return;
        }
        if (!canReact || isReacting || !props) return;
        setIsReacting(true);
        setLikeAnimation(true);
        setTimeout(() => setLikeAnimation(false), 300);

        const prev = userReaction;
        const optimisticNext = prev === 1 ? 0 : 1;

        applyReactionChange(prev, optimisticNext);

        try {
            const myHeaders = new Headers();
            const token = getToken();
            if(!token) return;
            myHeaders.append("Authorization", `Bearer ${token}`);
            myHeaders.append("Content-Type", "application/json");

            const response = await fetchApiResponse(
                `${env.apiBaseUrl}/api/videos/${props.id}/like`,
            { method: "POST", headers: myHeaders, redirect: "follow" }
            );

            if (!response.ok) throw new Error(`Reaction failed: ${response.status}`);
            const result = await response.json();
            const serverNext = result?.status ?? 0;
            applyReactionChange(optimisticNext, serverNext);
        } catch {
            applyReactionChange(optimisticNext, prev ?? 0);
        } finally {
            setIsReacting(false);
        }
    };

    const toggleDislike = async () => {
        const token = getToken();
        if (!token) {
            promptLoginRequired();
            return;
        }
        if (!canReact || isReacting || !props) return;
        setIsReacting(true);
        setDislikeAnimation(true);
        setTimeout(() => setDislikeAnimation(false), 300);

        const prev = userReaction;
        const optimisticNext = prev === -1 ? 0 : -1;

        applyReactionChange(prev, optimisticNext);

        try {
            const myHeaders = new Headers();
            const token = getToken();
            if(!token) return;
            myHeaders.append("Authorization", `Bearer ${token}`);
            myHeaders.append("Content-Type", "application/json");

            const response = await fetchApiResponse(
                `${env.apiBaseUrl}/api/videos/${props.id}/dislike`,
            { method: "POST", headers: myHeaders, redirect: "follow" }
            );

            if (!response.ok) throw new Error(`Reaction failed: ${response.status}`);
            const result = await response.json();
            const serverNext = result?.status ?? 0;

            applyReactionChange(optimisticNext, serverNext);
        } catch {
            applyReactionChange(optimisticNext, prev ?? 0);
        } finally {
            setIsReacting(false);
        }
    };

    const applyReactionChange = (prev: number | undefined, next: number) => {
        setLikeCount((c) => {
            let delta = 0;
            if (prev === 1 && next !== 1) delta -= 1;
            if (prev !== 1 && next === 1) delta += 1;
            return c + delta;
        });

        setUserReaction(next);
    };

    useEffect(() => {
        setUserReaction(props?.user_reaction);
        setLikeCount(props?.like_count ?? 0);
    }, [props?.user_reaction, props?.like_count]);

    const shareVideoLink = useCallback(() => {
        const fullPath = env.siteUrl + location.pathname + location.hash;

        if(navigator.share)
            return navigator.share({
                title: t("shareVideo"),
                text: t("playlistShareText"),
                url: fullPath
            });
        
        if(navigator.clipboard && window.isSecureContext)
            return navigator.clipboard.writeText(fullPath);
    }, [location.pathname, location.hash, t]);

    const viewVideoCopyrights = () => {
        setIsInfoPopupOpen(true);
    }

    const askAIAQuestion = () => {
        const openButton = document.getElementById("optiflowz-chat-open");

        if (!openButton) {
            return;
        }

        if(!document.getElementById("optiflowz-chat")?.classList?.contains("chat-open")){
            openButton.click();
        }

        setTimeout(() => {
            if (typeof window.optiflowzSendMessage === "function") {
                window.optiflowzSendMessage("I have a question about this video: " + props?.title);
            } else {
                console.error("optiflowzSendMessage nije dostupan na window objektu.");
            }
        }, 200);
    }

    if (isLoading) {
        return <SkeletonVideoInfo />;
    }

    if (!props) return null;

    return <>
        <div className="videoInfo">
            {topAction}
            <span className="videoTitleHolder flex items-start justify-between">
                <span>
                    <h2 className={`text-xl font-medium max-[500px]:text-lg${titlePrefix ? " videoTitleWithPrefix" : ""}`}>{titlePrefix}<span>{props.title}</span></h2>
                    {metadata !== false && <p className="weakText text-sm max-[500px]:text-xs">{metadata ?? <>{t("publishedOn")} {formatDate(props.created_at)}{!metadataOnly && <> • {formatViews(props.view?.counted ? props.view_count + 1 : props.view_count)}</>}</>}</p>}
                </span>

                <span className="functional max-[800px]:overflow-y-scroll max-[800px]:w-full no-scrollbar shrink-0 gap-2 flex items-center ml-3 max-[800px]:ml-0">
                    {!metadataOnly && <div className="flex bg-(--background2) rounded-full">
                        <button 
                            className={`${userReaction == 1 ? "bookmarked" : ""} ${likeAnimation ? "like-animate" : ""} bg-transparent! rounded-r-none! border-r! border-r-(--border1)! enabled:hover:bg-(--background3)! pl-3.5!`}
                            onClick={toggleLike} disabled={(!!getToken() && !canReact) || isReacting}
                            title={t("likeVideo")}
                        >
                            {LikeSVG}
                            <p>{likeCount}</p>
                        </button>
                        <button 
                            className={`${userReaction == -1 ? "bookmarked" : ""} ${dislikeAnimation ? "dislike-animate" : ""} bg-transparent! rounded-l-none! enabled:hover:bg-(--background3)! pr-3.5!`}
                            onClick={toggleDislike} disabled={(!!getToken() && !canReact) || isReacting}
                            title={t("dislikeVideo")}
                        >
                            {DislikeSVG}
                        </button>
                    </div>}

                    <button onClick={shareVideoLink} title={t("shareVideo")}>
                        {ShareSVG}
                        <p>{t("share")}</p>
                    </button>

                    {!metadataOnly && <button className={`aiButton ${aiButtonAnimation ? "ai-bubbly-animate" : ""}`} onClick={askAIAQuestion} title={t("askAI")}>
                        <span className="aiIconWrap">{AIButtonSVG}</span>
                        <p>{t("askAI")}</p>
                    </button>}

                    {!metadataOnly && <button className="p-1.75!" onClick={viewVideoCopyrights} title={t("viewCopyrightInfo")}>
                        {InfoSVG}
                    </button>}
                </span>
            </span>

            {props?.uploader_id && props?.uploader_name ?
            <Link to={`/channel/${props.uploader_id}`} className="mt-3 p-3.75 author rounded-2xl! flex items-center transition-all bg-(--background2)! hover:bg-(--background3)! max-[500px]:flex-col max-[500px]:items-start max-[500px]:gap-3">
                <h2 className="text-lg font-semibold mr-2 max-[500px]:text-sm">{t("channelLabel")}:</h2>

                <span>
                    <img src={props?.uploader_image} alt={t("profilePhotoAlt")} />
                    <p className="weakText max-[500px]:text-sm">{props?.uploader_name}</p>
                </span>
            </Link>
            : null}

            {props?.people?.filter((person) => person?.type == 0).length > 0 ?
            <span className="mt-3 p-3.75 author rounded-2xl! flex items-center transition-all cursor-pointer bg-(--background2)! hover:bg-(--background3)! max-[500px]:flex-col max-[500px]:items-start max-[500px]:gap-3" onClick={() => {setIsChairPopupOpen(true); setIsChair(0);}} role="button" tabIndex={0}>
                <h2 className="text-lg font-semibold mr-2 max-[500px]:text-sm">{t("chairsLabel")}</h2>

                <span>
                    {props?.people
                        ?.filter((person) => person?.type == 0)
                        ?.map((person, index) => 
                        <img key={index} src={person?.image_url} alt={t("profilePhotoAlt")} />
                    )}
                    <p className="weakText max-[500px]:text-sm">{`${props?.people?.filter((person) => person?.type == 0)?.map(person => person.name).join(", ") || t("noChairs")}`}</p>
                </span>
            </span>
            : null}

            {props?.people?.filter((person) => person?.type == 1).length > 0 ?
            <span className="mt-3 p-3.75 author rounded-2xl! flex items-center transition-all cursor-pointer bg-(--background2)! hover:bg-(--background3)! max-[500px]:flex-col max-[500px]:items-start max-[500px]:gap-3" onClick={() => {setIsChairPopupOpen(true); setIsChair(1);}} role="button" tabIndex={0}>
                <h2 className="text-lg font-semibold mr-2 max-[500px]:text-sm">{t("speakersLabel")}</h2>

                <span>
                    {props?.people
                        ?.filter((person) => person?.type == 1)
                        ?.map((person, index) => 
                        <img key={index} src={person?.image_url} alt={t("profilePhotoAlt")} />
                    )}
                    <p className="weakText max-[500px]:text-sm">{`${props?.people?.filter((person) => person?.type == 1)?.map(person => person.name).join(", ") || t("noSpeakers")}`}</p>
                </span>
            </span>
            : null}

            <span
                className={`mt-3 p-3.75 rounded-2xl! bg-(--background2)! other flex flex-col transition-all ${
                !isExpanded && hasDescriptionOverflow && !isHoveringTags ? "cursor-pointer hover:bg-(--background3)!" : ""
                }`}
            >
                <div className="weakText description"
                    onClick={(e) => {
                    if (isExpanded || !hasDescriptionOverflow) return;
                    if (isClickOnTag(e.target)) return;
                    setIsExpanded(true);
                    }}
                >
                    <h2 className="mb-2 text-lg font-semibold max-[500px]:text-sm">{t("description")}</h2>

                    <p ref={descriptionRef} className={`max-[500px]:text-sm ${!isExpanded ? "line-clamp-4" : ""}`}>
                        {formatDescription(props?.description) || t("noDescription")}
                    </p>

                    {!isExpanded && hasDescriptionOverflow ? (
                        <span className="font-semibold mt-1 max-[500px]:text-sm">{t("more")}</span>
                    ) : isExpanded ? (
                        <button
                        onClick={(e) => {
                            e.stopPropagation();
                            setIsExpanded(false);
                        }}
                        className="showLess font-semibold mt-2 mb-5 hover:opacity-80 transition-opacity cursor-pointer bg-(--accentBlue) px-4 py-1.5 rounded-full flex gap-3 items-center"
                        >
                        {ArrowSVG}
                        <p className="text-(--text1)">{t("showLess")}</p>
                        </button>
                    ) : null}
                </div>

                {props && ready && (
                    <div className="videoPanelActions">
                        {props.chapters?.length > 0 && (
                        <button className="viewVideoChapters noHover"
                            onMouseEnter={() => setIsHoveringTags(true)}
                            onMouseLeave={() => setIsHoveringTags(false)}
                            onPointerEnter={() => setIsHoveringTags(true)}
                            onPointerLeave={() => setIsHoveringTags(false)}
                            onClick={onOpenChapter}
                        >
                            <span>
                                {props.chapters.slice(0, 3).map((chapter, index) => (
                                    <img key={`${chapter.startTime}-${index}`} src={chapter.thumbnail_url || DefaultThumbnail} alt="" />
                                ))}
                            </span>
                            <p>{t("videoChapterCount", { count: props?.chapters?.length || 0 })} {ArrowSVG}</p>
                        </button>

                        )}
                        {hasTranscript && <button className="viewVideoChapters viewVideoTranscript noHover"
                            onMouseEnter={() => setIsHoveringTags(true)}
                            onMouseLeave={() => setIsHoveringTags(false)}
                            onPointerEnter={() => setIsHoveringTags(true)}
                            onPointerLeave={() => setIsHoveringTags(false)}
                            onClick={onOpenTranscript}
                        >
                            <span className="descriptionActionIcon">{TranscriptSVG}</span>
                            <p>{t("transcript")} {ArrowSVG}</p>
                        </button>}
                        {onOpenNotes && <button className="viewVideoChapters viewVideoTranscript noHover"
                            onMouseEnter={() => setIsHoveringTags(true)}
                            onMouseLeave={() => setIsHoveringTags(false)}
                            onPointerEnter={() => setIsHoveringTags(true)}
                            onPointerLeave={() => setIsHoveringTags(false)}
                            onClick={onOpenNotes}
                        >
                            <span className="descriptionActionIcon">{NotesSVG}</span>
                            <p>{t("myNotes")} {ArrowSVG}</p>
                        </button>}
                    </div>
                )}

                {onOpenComments && (
                    <button
                        className="viewVideoComments noHover"
                        onMouseEnter={() => setIsHoveringTags(true)}
                        onMouseLeave={() => setIsHoveringTags(false)}
                        onPointerEnter={() => setIsHoveringTags(true)}
                        onPointerLeave={() => setIsHoveringTags(false)}
                        onClick={onOpenComments}
                    >
                        <p>{CommentSVG} {t("commentCount", { count: props?.comment_count ?? 0 })} {ArrowSVG}</p>
                    </button>
                )}

                {!!props?.tags?.length && (
                    <div
                        className="videoTagsBar mt-3"
                        onMouseEnter={() => setIsHoveringTags(true)}
                        onMouseLeave={() => setIsHoveringTags(false)}
                        onPointerEnter={() => setIsHoveringTags(true)}
                        onPointerLeave={() => setIsHoveringTags(false)}
                    >
                        <span
                            ref={videoTags}
                            className={`tags ${areTagsExpanded ? "isExpanded" : "isCollapsed"}`}
                        >
                            {tagsArray}
                        </span>

                        <button
                            ref={videoTagsButton}
                            type="button"
                            className={`videoTagsToggle noHover ${areTagsExpanded ? "isExpanded" : ""}`}
                            onClick={(e) => {
                                e.stopPropagation();
                                setAreTagsExpanded((current) => !current);
                            }}
                            aria-label={areTagsExpanded ? t("showLess") : t("more")}
                            title={areTagsExpanded ? t("showLess") : t("more")}
                        >
                            {ArrowSVG}
                        </button>
                    </div>
                )}
            </span>

            <ChairPopup props={props} open={isChairPopupOpen} type={isChair} onClose={() => setIsChairPopupOpen(false)} />
            <InfoPopup text={t("videoCopyrightInfo")} open={isInfoPopupOpen} onClose={() => setIsInfoPopupOpen(false)} />
        </div>
    </>;
}

export default VideoInfo;
