import { HttpError } from '../../../common/httpError.js';

export const REPLACEMENT_PASSTHROUGH_PREFIX = 'replace:';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const REPLACEMENT_PASSTHROUGH_PATTERN =
  /^replace:([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/i;

export function isValidUuid(value) {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

export function formatReplacementPassthrough(replacementId) {
  return `${REPLACEMENT_PASSTHROUGH_PREFIX}${replacementId}`;
}

export function parseReplacementPassthrough(value) {
  if (typeof value !== 'string') return null;
  const match = value.trim().match(REPLACEMENT_PASSTHROUGH_PATTERN);
  return match ? match[1] : null;
}

export function parseMuxUploadOptions(inputBody = {}) {
  const normalizeAudio =
    inputBody?.normalize_audio === undefined ? false : inputBody.normalize_audio;
  if (typeof normalizeAudio !== 'boolean') {
    throw new HttpError(400, { message: 'normalize_audio must be a boolean' });
  }

  const generateSubtitles =
    inputBody?.generate_subtitles === undefined ? true : inputBody.generate_subtitles;
  if (typeof generateSubtitles !== 'boolean') {
    throw new HttpError(400, { message: 'generate_subtitles must be a boolean' });
  }

  let languageCode = null;
  let languageName = null;

  if (generateSubtitles) {
    languageCode = String(inputBody?.language_code ?? 'en')
      .trim()
      .toLowerCase();
    if (!languageCode) {
      throw new HttpError(400, { message: 'language_code must be non-empty' });
    }

    const defaultLanguageName =
      languageCode === 'auto' ? 'Auto-generated captions' : 'English';
    languageName = String(inputBody?.language_name ?? defaultLanguageName).trim();
    if (!languageName) {
      throw new HttpError(400, { message: 'language_name must be non-empty' });
    }
  }

  return {
    normalizeAudio,
    generateSubtitles,
    languageCode,
    languageName,
  };
}

export function buildMuxAssetSettings({
  playbackPolicy,
  normalizeAudio,
  generateSubtitles,
  languageCode,
  languageName,
  title,
  videoId,
  userId,
  passthrough,
}) {
  const settings = {
    playback_policies: [playbackPolicy],
    encoding_tier: 'baseline',
    normalize_audio: normalizeAudio,
    meta: {
      title,
      external_id: String(videoId),
      creator_id: String(userId),
    },
    passthrough: String(passthrough),
  };

  if (generateSubtitles) {
    settings.inputs = [
      {
        generated_subtitles: [
          {
            language_code: languageCode,
            name: languageName,
          },
        ],
      },
    ];
  }

  return settings;
}
