import Mux from '@mux/mux-node';
import { writePool } from '../../../database/index.js';
import { deleteMuxAssetBestEffort } from '../helpers/videoReplacementWebhook.js';

export async function cleanupReplacedAssets({
  signal,
  batchSize = 50,
  logger = console,
  muxClient = new Mux(),
} = {}) {
  signal?.throwIfAborted();

  const { rows } = await writePool.query(
    `SELECT id, video_id, previous_mux_asset_id
     FROM public.video_replacements
     WHERE previous_mux_asset_id IS NOT NULL
       AND previous_asset_deleted_at IS NULL
     ORDER BY completed_at ASC NULLS LAST, id ASC
     LIMIT $1`,
    [batchSize],
  );

  let deleted = 0;
  let failed = 0;

  for (const row of rows) {
    signal?.throwIfAborted();
    const ok = await deleteMuxAssetBestEffort(row.previous_mux_asset_id, muxClient);
    if (ok) {
      await writePool.query(
        `UPDATE public.video_replacements
         SET previous_asset_deleted_at = COALESCE(previous_asset_deleted_at, NOW()),
             updated_at = NOW()
         WHERE id = $1`,
        [row.id],
      );
      deleted++;
    } else {
      failed++;
    }
  }

  if (rows.length) {
    logger.log(
      `[video-replacement-cleanup] scanned=${rows.length} deleted=${deleted} failed=${failed}`,
    );
  }

  return {
    scanned: rows.length,
    deleted,
    failed,
    runAgainImmediately: rows.length === batchSize && deleted > 0,
  };
}
