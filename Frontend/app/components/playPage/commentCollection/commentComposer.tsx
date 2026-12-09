import { scrollWithinPlayerSheet } from "../playerCollection/sheetScroll";
import { memo, useEffect, useRef, useState, type RefObject } from "react";
import { CommentSendSVG } from "~/constants";
import type { VideoCommentT } from "~/types";
import { useI18n } from "~/i18n";

type CommentComposerProps = {
  maxLength?: number;
  userProfileImage: string;
  replyingTo: VideoCommentT | null;
  resetNonce: number;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  onChange?: (value: string) => void;
  onCancelReply: () => void;
  onAutoResize: () => void;
  onSubmit: (content?: string) => void;
  isSubmitting: boolean;
  isSubmitError: boolean;
  scrollBackTo?: HTMLButtonElement | null;
};

function CommentComposer({
  maxLength,
  userProfileImage,
  replyingTo,
  resetNonce,
  textareaRef,
  onChange,
  onCancelReply,
  onAutoResize,
  onSubmit,
  isSubmitting,
  isSubmitError,
  scrollBackTo
}: CommentComposerProps) {
  const { t } = useI18n();
  const [value, setValue] = useState("");

  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const observerRef = useRef<IntersectionObserver | null>(null);
  const lastResetNonceRef = useRef(resetNonce);

  useEffect(() => {
    if (lastResetNonceRef.current === resetNonce) return;
    lastResetNonceRef.current = resetNonce;
    setValue("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "32px";
    }
  }, [resetNonce, textareaRef]);

  useEffect(() => {
    return () => {
      observerRef.current?.disconnect();
      observerRef.current = null;
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, []);

  const handleReplyClick = () => {
      if(scrollBackTo){
        if (!scrollWithinPlayerSheet(scrollBackTo)) scrollBackTo.scrollIntoView({ behavior: "smooth", block: "center" });
        const commentParent = (scrollBackTo.parentElement?.parentElement?.parentElement as HTMLDivElement);

        observerRef.current?.disconnect();
        const observer = new IntersectionObserver((entries) => {
          if (entries[0].isIntersecting && commentParent) {
            commentParent.classList.add("focusedComment");

            if(timeoutRef.current) {
              clearTimeout(timeoutRef.current);
            }
            timeoutRef.current = setTimeout(() => {
              commentParent.classList.remove("focusedComment");
            }, 1010);

            observer.unobserve(scrollBackTo);
            observer.disconnect();
            if (observerRef.current === observer) observerRef.current = null;
          }
        }, { threshold: 0.5 });
        observerRef.current = observer;
        observer.observe(scrollBackTo);
      }
  };

  const handleSubmit = () => {
    const content = value.trim();
    if (!content || isSubmitting) return;
    onSubmit(content);
  };

  return (
    <div className="comment-input bg-(--background2) rounded-xl px-3 py-3 flex w-full gap-3 items-start">
      <img
        src={userProfileImage}
        alt={t("profilePhotoAlt")}
        className="w-9 h-9 rounded-full object-cover border-2! border-(--borderWhite)! border-solid! mt-0.5 shrink-0"
      />

      <div className="flex-1 min-w-0">
        {replyingTo && (
          <div className="flex items-center gap-1 mb-2 text-sm opacity-80">
            <span
              onClick={handleReplyClick}
              className="replyIndicator"
            >
              {t("replyingTo", { name: replyingTo.author_full_name })}
            </span>
            <button
              type="button"
              onClick={onCancelReply}
              className="reply bg-(--background2)! hover:bg-(--background3)! mt-0! ml-0!"
            >
              {t("cancel")}
            </button>
          </div>
        )}

        <div className="flex items-start gap-3">
          <div className="flex-1 min-w-0 min-h-9 pt-1">
            <textarea
              ref={textareaRef}
              placeholder={replyingTo ? t("replyToPlaceholder", { name: replyingTo.author_full_name }) : t("addCommentPlaceholder")}
              rows={1}
              maxLength={maxLength}
              value={value}
              onChange={(e) => {
                setValue(e.target.value);
                onChange?.(e.target.value);
              }}
              onInput={onAutoResize}
              onFocus={onAutoResize}
              className="block w-full outline-none text-lg font-medium resize-none bg-transparent leading-6 overflow-hidden min-h-6 max-h-40 py-1"
              style={{ height: "32px" }}
            />
          </div>

          {isSubmitError && <span className="text-sm text-(--accentRed) mr-auto self-center">{t("failedToPostComment")}</span>}

          <button
            type="button"
            onClick={handleSubmit}
            disabled={!value.trim() || isSubmitting}
            aria-label={replyingTo ? t("sendReply") : t("sendComment")}
            className="px-4 py-2 rounded-full bg-(--accentBlue) hover:bg-(--accentBlue2) transition-colors cursor-pointer text-(--text1) disabled:opacity-50 disabled:cursor-not-allowed disabled:bg-(--accentBlue)! shrink-0 self-end max-[500px]:flex max-[500px]:items-center max-[500px]:justify-center max-[500px]:p-2"
          >
            {isSubmitting ? (
              t("posting")
            ) : (
              <>
                <span className="max-[500px]:hidden">{replyingTo ? t("reply") : t("comment")}</span>
                <span className="hidden max-[500px]:inline-flex items-center justify-center">{CommentSendSVG}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

export default memo(CommentComposer);
