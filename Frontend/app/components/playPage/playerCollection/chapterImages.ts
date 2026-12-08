export type ChapterImage = {
  startTime?: number;
  start_time?: number;
  time?: number;
  timestamp?: number;
  thumbnail_url?: string | null;
};

// The media track carries titles and times. Pass the matching images through the theme separately.
export function chapterImageMap(chapters?: ChapterImage[]) {
  const images: Record<number, string> = {};
  for (const chapter of chapters ?? []) {
    const start = Number(chapter.startTime ?? chapter.start_time ?? chapter.time ?? chapter.timestamp);
    if (Number.isFinite(start) && chapter.thumbnail_url) images[start] = chapter.thumbnail_url;
  }
  return JSON.stringify(images);
}
