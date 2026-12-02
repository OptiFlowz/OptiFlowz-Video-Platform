import { fetchApiResponse } from "~/API";
import { useQuery } from "@tanstack/react-query";
import { env } from "~/env";

type CaptionsResult = {
  status: "available" | "not_available" | "generating";
  text: string;
};

export type GeneratedCaption = { id: string; language: string; name: string };

export function captionQueryString(selection: string) {
  return selection.startsWith("track:")
    ? new URLSearchParams({ generated_track_id: selection.slice(6) }).toString()
    : new URLSearchParams({ lang: selection }).toString();
}

export function useGeneratedCaptions(videoId: string | null, token: string) {
  return useQuery({
    queryKey: ["generated-captions", videoId, token],
    enabled: Boolean(videoId && token),
    queryFn: async ({ signal }): Promise<GeneratedCaption[] | null> => {
      const response = await fetchApiResponse(
        `${env.apiBaseUrl.replace(/\/$/, "")}/api/video-moderation/subtitle/${encodeURIComponent(videoId!)}?list=generated`,
        { headers: { Authorization: `Bearer ${token}` }, signal, cache: "no-store" },
      );
      if (response.status === 202) return null;
      if (!response.ok) throw new Error("Unable to load generated captions");
      return response.json();
    },
    refetchInterval: query => query.state.data === null ? 5000 : false,
  });
}

export function useEditorCaptions(videoId: string | null, language: string, token: string) {
  return useQuery({
    queryKey: ["editor-captions", videoId, language, token],
    enabled: Boolean(videoId && token),
    queryFn: async ({ signal }): Promise<CaptionsResult> => {
      const response = await fetchApiResponse(
        `${env.apiBaseUrl.replace(/\/$/, "")}/api/video-moderation/subtitle/${encodeURIComponent(videoId!)}?${captionQueryString(language)}`,
        { headers: { Authorization: `Bearer ${token}` }, signal, cache: "no-store" },
      );
      if (response.status === 202) return { status: "generating", text: "" };
      if (response.status === 404) {
        const body = await response.json().catch(() => null);
        if (body?.code === "NO_CAPTIONS") return { status: "not_available", text: "" };
      }
      if (response.status !== 200) {
        throw Object.assign(new Error("Unable to load captions"), { status: response.status });
      }
      const text = await response.text();
      // A proxy/login page or JSON error is not an editable caption track.
      if (!/^\uFEFF?WEBVTT(?:\s|$)/.test(text)) throw new Error("Invalid caption response");
      return { status: "available", text };
    },
    retry: (count, error) => count < 2 && ![401, 403, 404].includes(Number((error as { status?: number }).status)),
    refetchInterval: query => query.state.data?.status === "generating" && !query.state.error ? 5000 : false,
    refetchOnMount: "always",
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    gcTime: 0,
  });
}
