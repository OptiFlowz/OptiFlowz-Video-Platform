"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { permissionGroupLabel, permissionLabel } from "~/authorization/permissionLabels";
import { getRoleLabel } from "~/authorization/roleLabels";
import {
  AutoPlaySVG,
  BookmarkSVG,
  LibrarySVG,
  PermissionAddCircleSVG,
  PermissionAnalyticsSVG,
  PermissionChatSVG,
  PermissionClearSVG,
  PermissionEditSVG,
  PermissionEyeSVG,
  PermissionHandSVG,
  PermissionPaletteSVG,
  PermissionSettingsSVG,
  PermissionUsersSVG,
  RoleDeleteSVG,
  ShareSVG,
  ThumbIcon,
  UploadSVG,
} from "~/constants";
import { useI18n } from "~/i18n";

export type PermissionId = string;

export type RolePermission = {
  id: PermissionId;
  key: string;
  description: string;
  group_name: string;
  resource_type: string | null;
  risk_level: "normal" | "sensitive" | "dangerous";
};

export type PermissionGroup = {
  name: string;
  permissions: RolePermission[];
};

export type PlatformRole = {
  id: string;
  name: string;
  type: "System" | "Custom";
  users: number;
  permissions: PermissionId[];
  deniedPermissions: PermissionId[];
  position: number;
  isDefault: boolean;
  canUpdate: boolean;
  canDelete: boolean;
};

function getPermissionIcon(permission: RolePermission) {
  const group = permission.group_name.toLowerCase();
  const key = permission.key.toLowerCase();

  if (key.includes("delete")) return RoleDeleteSVG;
  if (key.includes("react")) return <ThumbIcon />;
  if (key.includes("progress") || key.includes("participate")) return AutoPlaySVG;
  if (key.includes("export")) return ShareSVG;
  if (key.includes("save")) return BookmarkSVG;
  if (key === "videos.create") return UploadSVG;
  if (key.includes("library.read")) return LibrarySVG;
  if (group === "analytics" || group === "reports") return PermissionAnalyticsSVG;
  if (group === "comments") return PermissionChatSVG;
  if (group === "members" || group === "people") return PermissionUsersSVG;
  if (group === "roles") return PermissionSettingsSVG;
  if (key.includes("create")) return PermissionAddCircleSVG;
  if (key.includes("update") || key.includes("manage")) return PermissionEditSVG;
  if (group === "quizzes") return PermissionPaletteSVG;
  return PermissionEyeSVG;
}

export const RoleEditorModal = memo(function RoleEditorModal({
  open,
  role,
  permissionGroups,
  isPermissionsLoading,
  permissionsError,
  onRetryPermissions,
  isSaving,
  saveError,
  onClose,
  onSave,
}: {
  open: boolean;
  role: PlatformRole | null;
  permissionGroups: PermissionGroup[];
  isPermissionsLoading: boolean;
  permissionsError: Error | null;
  onRetryPermissions: () => void;
  isSaving: boolean;
  saveError: Error | null;
  onClose: () => void;
  onSave: (name: string, selectedPermissions: PermissionId[], isDefault: boolean) => void;
}) {
  const { t } = useI18n();
  const duration = 200;
  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);
  const [name, setName] = useState("");
  const [selectedPermissions, setSelectedPermissions] = useState<PermissionId[]>([]);
  const [isDefault, setIsDefault] = useState(false);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  const permissions = useMemo(
    () => permissionGroups.flatMap((group) => group.permissions),
    [permissionGroups],
  );
  const allPermissionIds = useMemo(
    () => permissions.map((permission) => permission.id),
    [permissions],
  );

  useEffect(
    () => () => {
      if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    },
    [],
  );

  useEffect(() => {
    if (open) {
      setMounted(true);
      setVisible(false);
      setName(role?.name ?? "");
      setSelectedPermissions(role?.permissions ?? []);
      setIsDefault(role?.isDefault ?? false);
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          setVisible(true);
          if (!role) nameInputRef.current?.focus();
        }),
      );
      return;
    }

    setVisible(false);
    closeTimerRef.current = window.setTimeout(() => setMounted(false), duration);
  }, [open, role]);

  useEffect(() => {
    if (!open || !role || !permissions.length) return;

    if (role.permissions.includes("*")) {
      setSelectedPermissions(allPermissionIds);
      return;
    }

    setSelectedPermissions(
      permissions
        .filter(
          (permission) =>
            role.permissions.includes(permission.id) ||
            role.permissions.includes(permission.key),
        )
        .map((permission) => permission.id),
    );
  }, [allPermissionIds, open, permissions, role]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, open]);

  if (!mounted) return null;

  const togglePermission = (permission: PermissionId) => {
    setSelectedPermissions((current) =>
      current.includes(permission)
        ? current.filter((item) => item !== permission)
        : [...current, permission],
    );
  };

  return createPortal(
    <div
      className={`platformRolePopup ${visible ? "visible" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label={
        role
          ? `${t("rolesEdit")}: ${getRoleLabel(role.name, role.type === "System", t)}`
          : t("rolesAdd")
      }
      onMouseDown={onClose}
    >
      <div className="platformRolePopupBackdrop bg-(--backgroundC1)" />
      <form
        className="platformRolePopupPanel"
        onSubmit={(event) => {
          event.preventDefault();
          const normalizedName = name.trim();
          if (!normalizedName) return;
          onSave(normalizedName, selectedPermissions, isDefault);
        }}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="platformRolePopupHeader">
          <h3>{t(role ? "rolesEdit" : "rolesAdd")}</h3>
          <p>{t(role ? "rolesEditHelp" : "rolesAddHelp")}</p>
        </div>

        <div className="platformRolePopupBody">
          <label className="platformRoleNameField">
            <span>{t("usersName")}</span>
            <span className="platformRoleNameControl">
              <input
                ref={nameInputRef}
                value={role?.type === "System" ? getRoleLabel(name, true, t) : name}
                onChange={(event) => setName(event.target.value)}
                readOnly={role?.type === "System"}
                maxLength={50}
                required
              />
              <small
                className={`roleTypeBadge roleBadgeTooltip ${(role?.type ?? "Custom").toLowerCase()}`}
                data-tooltip={
                  (role?.type ?? "Custom") === "System"
                    ? t("rolesSystemHelp")
                    : t("rolesCustomHelp")
                }
                tabIndex={0}
              >
                {t(role?.type === "System" ? "rolesSystem" : "rolesCustom")}
              </small>
            </span>
          </label>

          <div className="platformPermissionsHeader">
            <strong>{t("rolesPermissions")}</strong>
            <div>
              <button
                type="button"
                disabled={isPermissionsLoading || !!permissionsError || !permissions.length}
                onClick={() => setSelectedPermissions(allPermissionIds)}
              >
                {PermissionHandSVG}
                {t("rolesGiveAll")}
              </button>
              <button
                type="button"
                disabled={isPermissionsLoading || !!permissionsError || !permissions.length}
                onClick={() => setSelectedPermissions([])}
              >
                {PermissionClearSVG}
                {t("rolesClear")}
              </button>
            </div>
          </div>

          <div className="platformPermissionList">
            {isPermissionsLoading ? (
              <div className="platformPermissionState">
                <div className="uploadSpinner tiny" />
                <span>{t("rolesPermissionsLoading")}</span>
              </div>
            ) : permissionsError ? (
              <div className="errorBanner platformPermissionState">
                <p>{t("rolesPermissionsFailed")}</p>
                <button type="button" onClick={onRetryPermissions}>
                  {t("usersRetry")}
                </button>
              </div>
            ) : permissionGroups.length ? (
              permissionGroups.map((group) => (
                <section className="platformPermissionGroup" key={group.name}>
                  <h4>{permissionGroupLabel(group.name, t)}</h4>
                  <div>
                    {group.permissions.map((permission) => {
                      const checked = selectedPermissions.includes(permission.id);
                      return (
                        <label className="platformPermissionItem" key={permission.id}>
                          <span className="platformPermissionIcon">
                            {getPermissionIcon(permission)}
                          </span>
                          <span className="platformPermissionText">
                            <strong>
                              {permissionLabel(permission.key, permission.description, t)}
                            </strong>
                            <small>{permission.key}</small>
                          </span>
                          <input
                            className="quizPopupCheckbox appearance-none rounded-[6px]! p-2.25! border-2 cursor-pointer checked:bg-(--accentOrange)! transition-colors relative checked:after:content-['✓'] checked:after:absolute checked:after:text-(--text1) checked:after:text-sm checked:after:left-1/2 checked:after:top-1/2 checked:after:-translate-x-1/2 checked:after:-translate-y-1/2"
                            type="checkbox"
                            checked={checked}
                            onChange={() => togglePermission(permission.id)}
                            aria-label={permissionLabel(permission.key, permission.description, t)}
                          />
                        </label>
                      );
                    })}
                  </div>
                </section>
              ))
            ) : (
              <div className="platformPermissionState">{t("rolesPermissionsEmpty")}</div>
            )}
          </div>

          {role ? (
            <div className="platformDefaultRoleSection">
              <strong>{t("rolesDefault")}</strong>
              <label className="platformDefaultRoleControl">
                <span>
                  <strong>{t("rolesAssignOnRegistration")}</strong>
                  <small>{t("rolesDefaultHelp")}</small>
                </span>
                <input
                  className="quizPopupCheckbox appearance-none rounded-[6px]! p-2.25! border-2 cursor-pointer checked:bg-(--accentOrange)! transition-colors relative checked:after:content-['✓'] checked:after:absolute checked:after:text-(--text1) checked:after:text-sm checked:after:left-1/2 checked:after:top-1/2 checked:after:-translate-x-1/2 checked:after:-translate-y-1/2"
                  type="checkbox"
                  checked={isDefault}
                  onChange={(event) => setIsDefault(event.target.checked)}
                />
              </label>
            </div>
          ) : null}
        </div>

        {saveError ? (
          <p className="platformRoleMutationError" role="alert">
            {t(role ? "rolesUpdateFailed" : "rolesCreateFailed")}
          </p>
        ) : null}

        <div className="platformRolePopupActions">
          <button
            type="button"
            className="cancelBtn platformRoleCancelButton"
            onClick={onClose}
          >
            {t("cancel")}
          </button>
          <button
            type="submit"
            className="saveCaptionsBtn platformRoleSaveButton"
            disabled={isSaving}
          >
            {t(
              isSaving
                ? role
                  ? "saving"
                  : "rolesAdding"
                : role
                  ? "rolesSave"
                  : "rolesAdd",
            )}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
});
