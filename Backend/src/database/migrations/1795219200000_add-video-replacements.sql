-- Up Migration

CREATE TABLE public.video_replacements (
    id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
    video_id uuid NOT NULL REFERENCES public.videos(id) ON DELETE CASCADE,
    initiated_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
    mux_upload_id text NOT NULL UNIQUE,
    mux_asset_id text UNIQUE,
    status text NOT NULL DEFAULT 'waiting'
        CHECK (status IN ('waiting', 'preparing', 'completed', 'errored', 'cancelled', 'timed_out')),
    previous_mux_asset_id text,
    previous_asset_deleted_at timestamptz,
    normalize_audio boolean NOT NULL DEFAULT false,
    generate_subtitles boolean NOT NULL DEFAULT true,
    subtitle_language_code text,
    subtitle_language_name text,
    reset_chapters boolean NOT NULL DEFAULT false,
    reset_watch_progress boolean NOT NULL DEFAULT false,
    error_message text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    completed_at timestamptz
);

CREATE INDEX video_replacements_video_id_created_idx
    ON public.video_replacements (video_id, created_at DESC, id DESC);

-- Enforce at most one active replacement upload/processing job per video.
CREATE UNIQUE INDEX video_replacements_one_active_idx
    ON public.video_replacements (video_id)
    WHERE status IN ('waiting', 'preparing');

-- Fast lookup for background cleanup of previous Mux assets whose immediate deletion failed.
CREATE INDEX video_replacements_pending_cleanup_idx
    ON public.video_replacements (completed_at, id)
    WHERE previous_mux_asset_id IS NOT NULL AND previous_asset_deleted_at IS NULL;

-- Down Migration

DROP TABLE public.video_replacements;
