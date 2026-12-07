import { useIsFetching } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigation } from "react-router";

function PageLoader({ active = false }: { active?: boolean }){
    const isFetching = useIsFetching({ predicate: query => !query.state.data });
    const navigation = useNavigation();

    const [mounted, setMounted] = useState(false);
    const [shown, setShown] = useState(false);
    const [progress, setProgress] = useState(0);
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

    const isLoading = active || isFetching > 0 || navigation.state === "loading";

    useEffect(() => {
        if (intervalRef.current) { clearInterval(intervalRef.current); intervalRef.current = null; }

        if (isLoading) {
            if (timeoutRef.current) { clearTimeout(timeoutRef.current); timeoutRef.current = null; }
            if (postLoaderRef.current) { clearTimeout(postLoaderRef.current); postLoaderRef.current = null; }

            if (progressRef.current === 0 || progressRef.current >= 100) {
                setMounted(true);
                if (progressRef.current >= 100) changeProgress(0);
                // Paint the 0% frame first so opacity and scale transitions run cleanly.
                if (startTimeoutRef.current) clearTimeout(startTimeoutRef.current);
                startTimeoutRef.current = setTimeout(() => {
                    startTimeoutRef.current = null;
                    setShown(true);
                    changeProgress(70);
                }, 10);
            } else {
                setMounted(true);
                setShown(true);
            }

            intervalRef.current = setInterval(() => {
                if (progressRef.current > 0 && progressRef.current <= 85) {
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
                setShown(false);

                postLoaderRef.current = setTimeout(() => {
                    postLoaderRef.current = null;
                    setMounted(false);
                    changeProgress(0);
                }, 200);
            }, 350);
        } else if (startTimeoutRef.current) {
            clearTimeout(startTimeoutRef.current);
            startTimeoutRef.current = null;
            setShown(false);
            setMounted(false);
        }
    }, [isLoading, changeProgress]);

    useEffect(() => clearAllTimers, [clearAllTimers]);

    return (
        <div className={`fetchLoader${mounted ? "" : " displayNone"}${shown ? " show" : ""}`}>
            <span style={{ transform: `scaleX(${progress / 100})` }}></span>
        </div>
    );
}

export default PageLoader;
