import LatestPosts from "../posts/LatestPosts";
import { useAuthorization } from "~/authorization/authorization";
import { P } from "~/authorization/permissions";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { fetchVideo, ItemSliderT, fetchFeaturedPlaylist } from "~/types";
import { Link } from "react-router";
import { ArrowSVG } from "~/constants";
import { useQuery } from "@tanstack/react-query";
import { fetchFn } from "~/API";
import { fetchRecommendedVideos, type RecommendationResult } from "~/videoDiscovery";
import Item from "./item";
import PlaylistItem from "./playlistItem";
import CollectionItem from "./collectionItem";
import { getCollections } from "../collections/api";
import { getToken } from "~/functions";
import { useI18n } from "~/i18n";
import { usePrivacyPreferences } from "~/privacy/privacyPreferences";

const sliders = [
    { route: "videos/user/continue", title: "continueWatching", layout: "row", auth: true },
    { route: "videos/user/recommended", title: "recommendedForYou", layout: "grid", auth: true },
    { route: "videos/trending", title: "navTrending", layout: "grid", auth: false },
    { route: "videos/user/liked", title: "likedVideos", layout: "row", auth: true },
    { route: "videos/user/history", title: "watchHistory", layout: "row", auth: true },
    { route: "playlists/featured", title: "featuredPlaylists", layout: "playlist", auth: false },
    { route: "playlists/user/saved", title: "savedPlaylists", layout: "playlist", auth: true },
] as const;

const SkeletonItem = () => (
    <div className="skeleton-item">
        <div className="skeleton-thumbnail"></div>
        <div className="skeleton-content">
            <div className="skeleton-title"></div>
            <div className="skeleton-text"></div>
            <div className="skeleton-text short"></div>
        </div>
    </div>
);

function ItemSlider({props, showFeaturedCollections = false, showLatestPosts = false}: {props: ItemSliderT; showFeaturedCollections?: boolean; showLatestPosts?: boolean}){
    const { t } = useI18n();
    const { preferences } = usePrivacyPreferences();
    const [hydrated, setHydrated] = useState(false);
    const token = hydrated ? getToken() : null;
    const collectionRef = useRef<HTMLDivElement>(null);
    const [edges, setEdges] = useState({ overflow: false, left: false, right: false });
    const slider = sliders[props.type];
    const route = slider && `api/${slider.route}?limit=${props.limit || 20}`;
    const isPlaylist = slider?.layout === "playlist";
    const isGrid = slider?.layout === "grid";
    const requiresAuth = slider?.auth;
    const hasFeaturedCollections = props.type === 5 && showFeaturedCollections;
    const { can } = useAuthorization();
    const hasLibraryAccess = !requiresAuth || can(isPlaylist ? P.playlistsLibrary : P.videosLibrary);

    useLayoutEffect(() => setHydrated(true), []);

    type SliderData = RecommendationResult<fetchVideo> | fetchFeaturedPlaylist;

    const { data, isError, refetch } = useQuery<SliderData>({
        queryKey: [isPlaylist ? "playlist" : "video", props.type, props.limit, token],
        queryFn: ({ signal }) => {
            if (!route) throw new Error("Unknown slider type");
            const headers = new Headers();
            if (token) headers.set("Authorization", `Bearer ${token}`);
            const request = { route, options: { method: "GET", headers, signal } };
            if (isPlaylist) return fetchFn<fetchFeaturedPlaylist>(request);
            return props.type === 1 ? fetchRecommendedVideos<fetchVideo>(request) : fetchFn<fetchVideo>(request);
        },
        enabled: hydrated && hasLibraryAccess && !!route && (!requiresAuth || !!token) && (props.type !== 1 || preferences.personalization),
        gcTime: 30 * 60 * 1000,
        staleTime: 30_000,
        refetchOnWindowFocus: false,
    });

    const featuredCollections = useQuery({
        queryKey: ['collections', 'featured', 'public', props.limit],
        queryFn: ({ signal }) => getCollections({
            page: 1, limit: Math.min(props.limit || 20, 100), isFeatured: true, visibility: 'public',
        }, signal),
        enabled: hasFeaturedCollections,
        gcTime: 30 * 60 * 1000,
        refetchOnWindowFocus: false,
    });
    const collectionItems = hasFeaturedCollections ? featuredCollections.data?.collections ?? [] : [];
    const featuredError = hasFeaturedCollections && (isError || featuredCollections.isError);

    // Only horizontal collections need scroll controls and edge fades.
    useEffect(() => {
        if (isGrid) return;
        const updateScrollState = () => {
            if (!collectionRef.current) return;

            const { scrollLeft, scrollWidth, clientWidth } = collectionRef.current;
            const maxScrollLeft = scrollWidth - clientWidth;
            const overflow = data !== null && maxScrollLeft > 1;
            const left = overflow && scrollLeft > 1;
            const right = overflow && scrollLeft < maxScrollLeft - 1;
            setEdges(prev => prev.overflow === overflow && prev.left === left && prev.right === right
                ? prev : { overflow, left, right });
        };

        updateScrollState();

        const currentCollection = collectionRef.current;
        currentCollection?.addEventListener('scroll', updateScrollState, { passive: true });
        window.addEventListener('resize', updateScrollState);

        return () => {
            currentCollection?.removeEventListener('scroll', updateScrollState);
            window.removeEventListener('resize', updateScrollState);
        };
    }, [data, isGrid, featuredCollections.data, featuredCollections.isPending]);

    const itemsArray = useMemo(() => {
        if (!data) return null;
        if ("videos" in data) {
            return data.videos.slice(0, props.limit).map(item => <Item key={item.id} props={item} />);
        }
        return data.playlists.map(item => <PlaylistItem key={item.id} props={item} featured />);
    }, [data, props.limit]);

    if (!hasLibraryAccess || !route || (requiresAuth && !token) || (props.type === 1 && !preferences.personalization)) return null;

    const empty = !data || (("videos" in data) && data.videos.length === 0) || (("playlists" in data) && data.playlists.length === 0);
    if (empty && data && !collectionItems.length && !(hasFeaturedCollections && featuredCollections.isPending) && !featuredError && props.type != 1) return null;

    const scroll = (left: number) => collectionRef.current?.scrollBy({ left, behavior: "smooth" });
    const skeletons = () => Array.from({ length: props.limit || 4 }, (_, index) => (
        <SkeletonItem key={index} />
    ));

    return (
        <>
        {showLatestPosts && props.type === 1 && data && "videos" in data && <LatestPosts videos={data.videos} />}
        <div className="contentSection mt-8 max-[450px]:mt-3">
            <span className="collection-header">
                <span className="flex items-center gap-5">
                    <h2 className="subTitle p-0!">{collectionItems.length ? t("featured") : t(slider.title)}</h2>

                    {props.type != 1 && !collectionItems.length && itemsArray && (props.type === 2 ? itemsArray.length > 0 : itemsArray.length >= 5) && <Link className="button flex items-center gap-2 z-1" to={`/videos/${props.type}`}>
                        <p className="font-semibold">{t("viewAll")}</p>
                        {ArrowSVG}
                    </Link>}
                </span>
                
                {(data || collectionItems.length > 0) && !isGrid && edges.overflow && (
                    <div className="scroll-buttons">
                        <button 
                            className="scrollLeftBtn" 
                            onClick={() => scroll(-800)}
                            aria-label={t("scrollLeft")}
                        >
                            {ArrowSVG}
                        </button>
                        <button 
                            className="scrollRightBtn" 
                            onClick={() => scroll(800)}
                            aria-label={t("scrollRight")}
                        >
                            {ArrowSVG}
                        </button>
                    </div>
                )}
            </span>

            {featuredError && <div className="mt-4" role="alert">
                <p>{t("searchLoadFailed")}</p>
                <button type="button" className="button mt-4" onClick={() => {
                    if (isError) void refetch();
                    if (featuredCollections.isError) void featuredCollections.refetch();
                }}>{t("usersRetry")}</button>
            </div>}
            {isError && props.type === 1 ?
                <div className="watchToRecommend" role="alert">
                    <p>{t("searchLoadFailed")}</p>
                    <button type="button" className="button mt-4" onClick={() => void refetch()}>{t("usersRetry")}</button>
                </div>
                : itemsArray?.length == 0 && props.type == 1 ?
                <div className="watchToRecommend">{t(data && "hasWatchHistory" in data && data.hasWatchHistory ? "noMoreRecommendations" : "watchSomeVideos")}</div>
                : 
                <div
                    className={`collectionViewport ${!isGrid && edges.left ? "show-left-fade" : ""} ${!isGrid && edges.right ? "show-right-fade" : ""} ${isGrid ? 'notscrollable' : ''}`}
                >
                    <div ref={collectionRef} className={`collection ${isGrid ? 'notscrollable' : ''} ${isPlaylist ? "featuredColl" : ""}`}>
                        {!data && !(hasFeaturedCollections && isError) ? skeletons() : itemsArray}
                        {collectionItems.map(collection => <CollectionItem key={`collection-${collection.id}`} collection={collection} />)}
                        {hasFeaturedCollections && featuredCollections.isPending && data && <SkeletonItem />}
                    </div>
                </div>
            }
        </div>
        </>
    );
}

export default ItemSlider;
