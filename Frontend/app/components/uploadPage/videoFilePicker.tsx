import { useRef, useState } from "react";
import { UploadSVG } from "~/constants";
import { useI18n } from "~/i18n";
import LocalVideoEditor from "./localVideoEditor";
import VideoRecorder from "./videoRecorder";

type Props = {
  file: File | null;
  onChange: (file: File | null) => void;
  disabled: boolean;
  recording: boolean;
  onRecordingChange: (active: boolean) => void;
  editing: boolean;
  onEditingChange: (active: boolean) => void;
};

export function VideoFilePicker({ file, onChange, disabled, recording, onRecordingChange, editing, onEditingChange }: Props) {
  const { t } = useI18n();
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const locked = disabled || recording || editing;

  function select(candidate?: File) {
    if (!locked && candidate?.type.startsWith("video/")) onChange(candidate);
  }

  return <div className="videoFilePicker">
    <div style={recording ? { display: "none" } : undefined}
      className={`uploadZone ${dragging ? "dragging" : ""} ${file ? "hasFile" : ""} ${disabled ? "disabled" : ""}`}
      onDragOver={event => { event.preventDefault(); if (!locked) setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={event => { event.preventDefault(); setDragging(false); select(event.dataTransfer.files[0]); }}
      onClick={() => { if (!file && !locked) input.current?.click(); }}>
      <input ref={input} type="file" accept="video/*" hidden disabled={locked}
        onClick={event => event.stopPropagation()}
        onChange={event => { select(event.target.files?.[0]); event.target.value = ""; }} />
      {file ? <LocalVideoEditor file={file} disabled={disabled || recording}
        onChange={onChange} onRemove={() => onChange(null)} onEditingChange={onEditingChange} /> :
        <div className="uploadPrompt">{UploadSVG}<p>{t("dragDropVideoFile")}</p><span>{t("uploadOr")}</span>
          <button type="button" className="selectFileBtn" disabled={locked}>{t("uploadSelectFile")}</button>
        </div>}
    </div>
    {!file && !disabled && !editing && <VideoRecorder onAccept={selected => {
      onChange(selected);
      onRecordingChange(false);
    }} onActiveChange={onRecordingChange} />}
  </div>;
}
