"use client";

import { memo, useEffect, useRef, useState } from "react";

function useAnimatedPercentage(targetValue: number, resetKey: string, duration = 900) {
  const safeTarget = Math.min(100, Math.max(0, Number.isFinite(targetValue) ? targetValue : 0));
  const [animatedValue, setAnimatedValue] = useState(0);
  const currentValueRef = useRef(0);
  const resetKeyRef = useRef(resetKey);

  useEffect(() => {
    if (resetKeyRef.current !== resetKey) {
      resetKeyRef.current = resetKey;
      currentValueRef.current = 0;
      setAnimatedValue(0);
    }

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      currentValueRef.current = safeTarget;
      setAnimatedValue(safeTarget);
      return;
    }

    const startValue = currentValueRef.current;
    const difference = safeTarget - startValue;
    const startTime = performance.now();
    let animationFrame = 0;

    const animate = (currentTime: number) => {
      const progress = Math.min(1, (currentTime - startTime) / duration);
      const easedProgress = 1 - Math.pow(1 - progress, 3);
      const nextValue = startValue + difference * easedProgress;
      currentValueRef.current = nextValue;
      setAnimatedValue(nextValue);

      if (progress < 1) animationFrame = requestAnimationFrame(animate);
    };

    animationFrame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(animationFrame);
  }, [duration, resetKey, safeTarget]);

  return animatedValue;
}

export const EngagementMeter = memo(function EngagementMeter({
  percentage,
  resetKey,
  label,
}: {
  percentage: number;
  resetKey: string;
  label: string;
}) {
  const animatedPercentage = useAnimatedPercentage(percentage, resetKey);
  const labelPosition = Math.min(97, Math.max(3, animatedPercentage));

  return (
    <div className="videoAnalyticsEngagementMeter">
      <div className="videoAnalyticsEngagementValueRow">
        <strong style={{ left: `${labelPosition}%` }}>{Math.round(animatedPercentage)}%</strong>
      </div>
      <div
        className="videoAnalyticsEngagementTrack"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(percentage)}
      >
        <i style={{ transform: `scaleX(${animatedPercentage / 100})` }} />
      </div>
    </div>
  );
});
