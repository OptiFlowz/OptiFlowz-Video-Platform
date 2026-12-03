import { useEffect, useRef, useState } from "react";
import { useI18n } from "~/i18n";
import { AudioPlayerControls } from "./audioPlayerControls";
import styles from "./dubbingPanel.module.css";

export default function LocalAudioPreview({ file }: { file: File }) {
  const { t } = useI18n();
  const ref = useRef<HTMLAudioElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const audio = ref.current;
    if (!audio) return;
    const url = URL.createObjectURL(file);
    setFailed(false);
    audio.src = url;
    return () => {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      URL.revokeObjectURL(url);
    };
  }, [file]);
  return <div className={styles.previewControls}>
    <AudioPlayerControls name={file.name}>
      <audio slot="media" ref={ref} preload="metadata" onError={() => setFailed(true)} />
    </AudioPlayerControls>
    {failed && <small role="alert" className={styles.error}>{t("videoPlaybackUnavailable")}</small>}
  </div>;
}
