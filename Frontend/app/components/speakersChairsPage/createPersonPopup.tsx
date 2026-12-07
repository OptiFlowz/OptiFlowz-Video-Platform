import "~/styles/management.css";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import DefaultProfile from "../../../assets/DefaultProfile.webp";
import { CloseSVG, UploadSVG } from "~/constants";
import { useI18n } from "~/i18n";
import ProfileImageCropper from "../accountPage/profileImageCropper";

export type CreatePersonPayload = {
  first_name: string;
  last_name: string;
  image_url: string;
  biography: string;
  image_file: File | null;
};

type Props = {
  children?: React.ReactNode;
  open: boolean;
  onClose: () => void;
  onSubmit: (payload: CreatePersonPayload) => Promise<void>;
  initialValues?: CreatePersonPayload | null;
  mode?: "create" | "edit";
};

const emptyForm: CreatePersonPayload = {
  first_name: "",
  last_name: "",
  image_url: "",
  biography: "",
  image_file: null,
};

function revokePreviewUrl(url: string | null) {
  if (url?.startsWith("blob:")) {
    URL.revokeObjectURL(url);
  }
}

function CreatePersonPopup({
  children,
  open,
  onClose,
  onSubmit,
  initialValues,
  mode = "create",
}: Props) {
  const { t } = useI18n();
  const DURATION = 200;
  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);
  const [form, setForm] = useState<CreatePersonPayload>(emptyForm);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const initialized = useRef(false);
  const firstNameRef = useRef<HTMLInputElement>(null);
  const profilePictureInputRef = useRef<HTMLInputElement>(null);
  const closeTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (closeTimeoutRef.current) {
        window.clearTimeout(closeTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => () => revokePreviewUrl(previewUrl), [previewUrl]);

  useEffect(() => {
    if (open) {
      if (initialized.current) return;
      initialized.current = true;
      if (closeTimeoutRef.current) window.clearTimeout(closeTimeoutRef.current);
      setCropFile(null);
      setMounted(true);
      setVisible(false);
      setForm(initialValues ?? emptyForm);
      setError(null);
      setIsSubmitting(false);
      setPreviewUrl(initialValues?.image_url || null);

      if (profilePictureInputRef.current) {
        profilePictureInputRef.current.value = "";
      }

      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          setVisible(true);
          firstNameRef.current?.focus();
        });
      });
      return;
    }

    initialized.current = false;
    setCropFile(null);
    setVisible(false);
    closeTimeoutRef.current = window.setTimeout(() => setMounted(false), DURATION);
  }, [initialValues, open]);

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isSubmitting) {
        if (cropFile) setCropFile(null);
        else onClose();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [cropFile, isSubmitting, onClose, open]);

  const setField = (field: keyof CreatePersonPayload, value: string) => {
    setForm((current) => ({
      ...current,
      [field]: value,
    }));
  };

  const handlePictureChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setError(t("personSelectImageFile"));
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setError(t("imageTooLargeAlert"));
      return;
    }

    setError(null);
    setCropFile(file);
  };

  const applyCroppedPicture = (file: File) => {
    setPreviewUrl(URL.createObjectURL(file));
    setForm((current) => ({ ...current, image_file: file }));
    setCropFile(null);
  };

  const handleRemovePicture = () => {
    if (profilePictureInputRef.current) {
      profilePictureInputRef.current.value = "";
    }

    setPreviewUrl(null);
    setForm((current) => ({
      ...current,
      image_file: null,
      image_url: initialValues ? "" : current.image_url,
    }));
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (cropFile || isSubmitting) return;

    const first_name = form.first_name.trim();
    const last_name = form.last_name.trim();

    if (!first_name || !last_name) {
      setError(t("personNameRequired"));
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      await onSubmit({
        first_name,
        last_name,
        image_url: previewUrl || initialValues?.image_url || "",
        biography: form.biography.trim(),
        image_file: form.image_file,
      });
      setForm(emptyForm);
    } catch (err) {
      console.error("Error creating person:", err);
      setError(t("personCreateFailed"));
      setIsSubmitting(false);
    }
  };

  if (!mounted) return null;

  return createPortal(
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center popupMotionLayer ${
        visible ? "opacity-100" : "opacity-0"
      }`}
      role="dialog"
      aria-modal="true"
      aria-label={cropFile ? t("profileCropTitle") : mode === "edit" ? t("adminEditPerson") : t("personCreate")}
      onMouseDown={() => {
        if (!isSubmitting) onClose();
      }}
    >
      <div
        className="absolute inset-0 bg-(--backgroundC2)"
      />

      <div
        className={`createPersonPopup relative w-[min(560px,92vw)] rounded-3xl border border-(--border1) bg-(--background1) p-6 shadow-2xl shadow-(color:--seethroughtBlack) popupMotionPanel ${
          visible ? "isOpen" : ""
        }`}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="text-xl font-semibold">
              {cropFile ? t("profileCropTitle") : mode === "edit" ? t("adminEditPerson") : t("personAdd")}
            </h3>
            <p className="mt-2 text-sm opacity-80" hidden={!!cropFile}>
              {mode === "edit"
                ? t("personEditDescription")
                : t("personCreateDescription")}
            </p>
          </div>
        </div>

        {open && cropFile && <div className="personCropEditor">
          <ProfileImageCropper file={cropFile} onCancel={() => setCropFile(null)} onApply={applyCroppedPicture} />
        </div>}

        <form className="mt-5 flex flex-col gap-4" style={cropFile ? { display: "none" } : undefined} onSubmit={handleSubmit}>
          <span className="userPictureInput mx-auto">
            <label htmlFor="personPictureInput">
              <img
                src={previewUrl || DefaultProfile}
                alt={t("personProfilePicAlt")}
                onError={(e) => {
                  e.currentTarget.src = DefaultProfile;
                }}
              />
              <span>{UploadSVG}</span>
            </label>

            {previewUrl && (
              <button type="button" className="remove" disabled={isSubmitting} onClick={handleRemovePicture}>
                {CloseSVG}
              </button>
            )}

            <input
              ref={profilePictureInputRef}
              id="personPictureInput"
              type="file"
              name="personPicture"
              accept="image/jpeg,image/png,image/webp"
              disabled={isSubmitting}
              onChange={handlePictureChange}
            />
          </span>

          {children && <fieldset disabled={isSubmitting} className="accessChoices">{children}</fieldset>}

          <div className="grid grid-cols-2 gap-4 max-[640px]:grid-cols-1">
            <label className="flex flex-col gap-2">
              <span className="text-sm font-medium">{t("firstName")}</span>
              <input
                ref={firstNameRef}
                type="text"
                value={form.first_name}
                onChange={(event) => setField("first_name", event.target.value)}
                placeholder={t("firstName")}
                className="w-full rounded-2xl border border-(--border1) bg-(--background2) px-4 py-3 outline-none transition-colors focus:border-(--accentBlue)"
                maxLength={80}
                disabled={isSubmitting}
              />
            </label>

            <label className="flex flex-col gap-2">
              <span className="text-sm font-medium">{t("lastName")}</span>
              <input
                type="text"
                value={form.last_name}
                onChange={(event) => setField("last_name", event.target.value)}
                placeholder={t("lastName")}
                className="w-full rounded-2xl border border-(--border1) bg-(--background2) px-4 py-3 outline-none transition-colors focus:border-(--accentBlue)"
                maxLength={80}
                disabled={isSubmitting}
              />
            </label>
          </div>

          <label className="flex flex-col gap-2">
            <span className="text-sm font-medium">{t("biography")}</span>
            <textarea
              value={form.biography}
              onChange={(event) => setField("biography", event.target.value)}
              placeholder={t("personShortBioPlaceholder")}
              className="min-h-36 w-full rounded-2xl border border-(--border1) bg-(--background2) px-4 py-3 outline-none transition-colors focus:border-(--accentBlue)"
              maxLength={2000}
              disabled={isSubmitting}
            />
          </label>

          {error && <p className="text-sm text-(--accentRed)">{error}</p>}

          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="button cursor-pointer rounded-full bg-(--background2) px-5 py-2.5 hover:bg-(--background3)"
            >
              {t("adminCancel")}
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="button cursor-pointer rounded-full bg-(--accentBlue) px-5 py-2.5 text-(--text1) hover:bg-(--accentBlue2) disabled:cursor-not-allowed disabled:opacity-70"
            >
              {isSubmitting
                ? mode === "edit"
                  ? t("saving")
                  : t("creating")
                : mode === "edit"
                  ? t("adminSave")
                  : t("create")}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}

export default CreatePersonPopup;
