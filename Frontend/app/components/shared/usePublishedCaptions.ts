import { useQuery } from "@tanstack/react-query";
import { useVideoPlayback } from "../playback/useVideoPlayback";
import { parseAttributes } from "./hlsAttributes";

export function publishedCaptions(manifest: string) {
  const captions: { language: string; name: string }[] = [];
  for (const line of manifest.split(/\r?\n/)) {
    if (!line.startsWith("#EXT-X-MEDIA:")) continue;
    const { type, language, name } = parseAttributes(line.slice("#EXT-X-MEDIA:".length));
    if (type === "SUBTITLES" && language) captions.push({ language, name: name || "" });
  }
  return captions;
}

// The master playlist advertises published tracks before playback starts.
// Read only its metadata, using the same signed or public URL as the preview.
export function usePublishedCaptions(videoId: string | null, revision: number) {
  const playback = useVideoPlayback(videoId ?? undefined);
  const url = playback.data?.stream_url;
  return useQuery({
    queryKey: ["published-captions", videoId, url, revision],
    enabled: Boolean(url && videoId),
    queryFn: async ({ signal }) => {
      const response = await fetch(url!, { signal, cache: "no-store" });
      if (!response.ok) throw new Error("Unable to load the caption languages");
      return publishedCaptions(await response.text());
    },
    staleTime: Infinity,
    gcTime: 0,
  }).data;
}
