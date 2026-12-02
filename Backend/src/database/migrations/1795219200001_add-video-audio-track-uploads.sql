-- Up Migration

CREATE TABLE public.video_audio_track_uploads (
    id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
    video_id uuid NOT NULL REFERENCES public.videos(id) ON DELETE CASCADE,
    mux_asset_id text NOT NULL,
    mux_track_id text NOT NULL UNIQUE,
    r2_key text NOT NULL,
    deleted_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX video_audio_track_uploads_pending_idx
    ON public.video_audio_track_uploads (created_at, id)
    WHERE deleted_at IS NULL;

-- Down Migration

DROP TABLE public.video_audio_track_uploads;
