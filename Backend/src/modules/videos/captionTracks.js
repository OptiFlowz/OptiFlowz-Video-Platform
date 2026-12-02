export function isGeneratedCaption(track) {
  return track.type === 'text' &&
    (track.text_type === 'subtitles' || track.text_type === 'captions') &&
    track.text_source?.startsWith('generated_');
}

export function listGeneratedCaptions(tracks) {
  return tracks.filter(isGeneratedCaption).map(track => ({
    id: track.id,
    language: track.language_code || 'und',
    name: track.name || '',
  }));
}

export function findCaption(tracks, language, generatedId) {
  if (generatedId) {
    return tracks.find(track => track.id === generatedId && isGeneratedCaption(track));
  }
  return tracks.find(track => track.type === 'text' &&
    (track.text_type === 'subtitles' || track.text_type === 'captions') &&
    String(track.language_code || '').toLowerCase() === language);
}
