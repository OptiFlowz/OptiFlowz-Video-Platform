// chapterCard.tsx
import { memo } from "react";
import { formatDuration } from "~/functions";
import type { ChapterT } from "~/types";
import DefaultThumbnail from "../../../../assets/DefaultThumbnail.webp";

function ChapterCard({
  props,
  isActive,
}: {
  props: ChapterT;
  isActive: boolean;
}) {
  const start = Number(
    props?.startTime ?? (props as any)?.start_time ?? (props as any)?.time ?? 0
  );

  function setPlayerTime() {
    window.dispatchEvent(new CustomEvent("player:seek", { detail: { seconds: start } }));
  }

  return (
    <div
      className={`playCard chapterCard flex gap-4 items-start rounded-xl transition-all hover:cursor-pointer ${
        isActive ? "active" : ""
      }`}
      onClick={setPlayerTime}
      onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setPlayerTime(); } }}
      role="button"
      tabIndex={0}
    >
      <span className="banner relative w-[50%]">
        <img loading="lazy" decoding="async" className="z-1 relative opacity-100" src={props.thumbnail_url || DefaultThumbnail} alt="" />
      </span>

      <span className="info flex flex-col gap-1">
        <h2 title={props?.title}>{props?.title}</h2>
        <p className="chapterStartTime">{formatDuration(start)}</p>
      </span>
    </div>
  );
}

export default memo(ChapterCard);
