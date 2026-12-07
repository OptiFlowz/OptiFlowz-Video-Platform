import { useIsFetching } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigation } from "react-router";
import { usePathname } from "next/navigation";
import { changeElementClass } from "~/functions";

function PageLoader({ active = false }: { active?: boolean }){
    const isFetching = useIsFetching({ predicate: query => !query.state.data });
    const navigation = useNavigation();
    const pathname = usePathname();

    const [progress, setProgress] = useState(0);
    const loaderRef = useRef<HTMLDivElement>(null);
    const startTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const postLoaderRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const progressRef = useRef(0);

    const clearAllTimers = useCallback(() => {
        if (startTimeoutRef.current) { clearTimeout(startTimeoutRef.current); startTimeoutRef.current = null; }
        if (timeoutRef.current) { clearTimeout(timeoutRef.current); timeoutRef.current = null; }
        if (postLoaderRef.current) { clearTimeout(postLoaderRef.current); postLoaderRef.current = null; }
        if (intervalRef.current) { clearInterval(intervalRef.current); intervalRef.current = null; }
    }, []);

    const changeProgress = useCallback((number: number) => {
        progressRef.current = number;
        setProgress(number);
    }, []);

    useEffect(() => {
        clearAllTimers();
        changeProgress(0);
        changeElementClass({element: loaderRef.current, timeout: 0});
    }, [pathname, clearAllTimers, changeProgress]);

    useEffect(() => {
        if (intervalRef.current) { clearInterval(intervalRef.current); intervalRef.current = null; }

        const isLoading = active || isFetching > 0 || navigation.state === "loading";

        if (isLoading) {
            if (timeoutRef.current) { clearTimeout(timeoutRef.current); timeoutRef.current = null; }
            if (postLoaderRef.current) { clearTimeout(postLoaderRef.current); postLoaderRef.current = null; }

            if (progressRef.current === 0) {
                changeElementClass({element: loaderRef.current, show: true});
                // Delay initial jump slightly to avoid flashing on very fast fetches.
                if (startTimeoutRef.current) clearTimeout(startTimeoutRef.current);
                startTimeoutRef.current = setTimeout(() => {
                    startTimeoutRef.current = null;
                    changeProgress(70);
                }, 10);
            }

            intervalRef.current = setInterval(() => {
                if (progressRef.current <= 85) {
                    changeProgress(progressRef.current + 5);
                }
            }, 400);
        } else if (progressRef.current !== 0) {
            if (startTimeoutRef.current) { clearTimeout(startTimeoutRef.current); startTimeoutRef.current = null; }
            changeProgress(100);

            if (timeoutRef.current) clearTimeout(timeoutRef.current);
            if (postLoaderRef.current) clearTimeout(postLoaderRef.current);

            timeoutRef.current = setTimeout(() => {
                timeoutRef.current = null;
                changeElementClass({element: loaderRef.current, timeout: 200});

                postLoaderRef.current = setTimeout(() => {
                    postLoaderRef.current = null;
                    changeProgress(0);
                }, 200);
            }, 500);
        }
    }, [active, isFetching, navigation.state, changeProgress]);

    useEffect(() => clearAllTimers, [clearAllTimers]);

    return (
        <div ref={loaderRef} className="fetchLoader displayNone">
            <span style={{ transform: `scaleX(${progress / 100})` }}></span>
        </div>
    );
}

export default PageLoader;
