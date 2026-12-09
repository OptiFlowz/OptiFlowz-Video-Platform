"use client";

import { useI18n } from "~/i18n";
import { getRoleLabel } from "~/authorization/roleLabels";
import { roleCatalogQuery, type ApiRole } from "~/authorization/roleCatalog";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchFn } from "~/API";
import { ConfirmDialog } from "~/components/confirmPopup/confirmDialog";
import { useConfirm } from "~/components/confirmPopup/useConfirm";
import { RoleAddSVG, RoleDeleteSVG, RoleWrenchSVG } from "~/constants";
import PlatformSettingsHeader from "./platformSettingsHeader";
import {
  RoleEditorModal,
  type PermissionGroup,
  type PermissionId,
  type PlatformRole,
} from "./roleEditorModal";

const LazyRoleOverviewChart = lazy(() => import("./roleOverviewChart"));

type RolePermissionsResponse = {
  success: boolean;
  groups: PermissionGroup[];
};

export default function AccessAndRoles() {
  const { t } = useI18n();
  const label = (role: PlatformRole) => getRoleLabel(role.name, role.type === "System", t);
  const [roles, setRoles] = useState<PlatformRole[]>([]);
  const [isPopupOpen, setIsPopupOpen] = useState(false);
  const [selectedRoleId, setSelectedRoleId] = useState<string | null>(null);
  const [token, setToken] = useState("");
  const roleHeadersRef = useRef(new Headers());
  const queryClient = useQueryClient();
  const { confirm, dialogProps } = useConfirm();
  const selectedRole = useMemo(
    () => roles.find((role) => role.id === selectedRoleId) ?? null,
    [roles, selectedRoleId]
  );

  useEffect(() => {
    const storedUser =
      localStorage.getItem("user") ?? sessionStorage.getItem("user");

    if (!storedUser) return;

    try {
      const parsedUser = JSON.parse(storedUser) as { token?: string };
      if (!parsedUser.token) return;

      roleHeadersRef.current = new Headers();
      roleHeadersRef.current.set("Content-Type", "application/json");
      roleHeadersRef.current.set("Authorization", `Bearer ${parsedUser.token}`);
      setToken(parsedUser.token);
    } catch (error) {
      console.error("Failed to parse stored user for permissions fetch:", error);
    }
  }, []);

  const {
    data: rolesResponse,
    isLoading: isRolesLoading,
    error: rolesError,
    refetch: refetchRoles,
  } = useQuery({
    ...roleCatalogQuery(token),
    enabled: !!token,
    refetchOnWindowFocus: false,
  });

  const {
    data: permissionsResponse,
    isLoading: isPermissionsLoading,
    error: permissionsError,
    refetch: refetchPermissions,
  } = useQuery({
    queryKey: ["role-permissions", token],
    queryFn: () =>
      fetchFn<RolePermissionsResponse>({
        route: "api/roles/permissions",
        options: {
          method: "GET",
          headers: roleHeadersRef.current,
        },
      }),
    enabled: !!token && isPopupOpen,
    refetchOnWindowFocus: false,
  });

  const permissionGroups =
    permissionsResponse?.success ? permissionsResponse.groups : [];

  const createRoleMutation = useMutation({
    mutationFn: ({ name, permissions, position }: { name: string; permissions: PermissionId[]; position: number }) =>
      fetchFn<{ success: boolean; role: ApiRole }>({
        route: "api/roles",
        options: {
          method: "POST",
          headers: roleHeadersRef.current,
          body: JSON.stringify({
            name,
            position,
            permissions: permissions.map((id) => ({ id, effect: "allow" as const })),
          }),
        },
      }),
    onSuccess: async () => {
      setIsPopupOpen(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["roles"] }),
        queryClient.invalidateQueries({ queryKey: ["user-permissions"] }),
      ]);
    },
  });

  const updateRoleMutation = useMutation({
    mutationFn: ({ roleId, name, permissions, deniedPermissions, position, isDefault }: { roleId: string; name: string; permissions: PermissionId[]; deniedPermissions: PermissionId[]; position: number; isDefault: boolean }) =>
      fetchFn<{ success: boolean; role: ApiRole }>({
        route: `api/roles/${roleId}`,
        options: {
          method: "PATCH",
          headers: roleHeadersRef.current,
          body: JSON.stringify({
            name,
            position,
            ...(isDefault ? { is_default: true } : {}),
            permissions: [...permissions.map((id) => ({ id, effect: "allow" as const })), ...deniedPermissions.filter(id => !permissions.includes(id)).map(id => ({ id, effect: "deny" as const }))],
          }),
        },
      }),
    onSuccess: async () => {
      setIsPopupOpen(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["roles"] }),
        queryClient.invalidateQueries({ queryKey: ["user-permissions"] }),
      ]);
    },
  });

  const deleteRoleMutation = useMutation({
    mutationFn: (roleId: string) =>
      fetchFn<{ success: boolean }>({
        route: `api/roles/${roleId}`,
        options: {
          method: "DELETE",
          headers: roleHeadersRef.current,
        },
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["roles"] }),
        queryClient.invalidateQueries({ queryKey: ["user-permissions"] }),
      ]);
    },
  });

  useEffect(() => {
    if (!rolesResponse?.success) return;

    setRoles(rolesResponse.roles.map<PlatformRole>((role) => ({
      id: role.id,
      name: role.name,
      type: role.is_system ? "System" : "Custom",
      users: role.member_count,
      deniedPermissions: role.permissions.filter(permission => permission.effect === "deny").map(permission => String(permission.id)),
      permissions: role.is_owner
        ? ["*"]
        : role.permissions
            .filter((permission) => permission.effect === "allow")
            .map((permission) => String(permission.id)),
      position: role.position,
      isDefault: role.is_default,
      canUpdate: role.can_update,
      canDelete: role.can_delete,
    })).sort((firstRole, secondRole) => firstRole.position - secondRole.position));
  }, [rolesResponse]);

  const calculateRolePosition = (permissions: PermissionId[], excludedRoleId?: string) => {
    const totalPermissionCount = permissionGroups.reduce(
      (total, group) => total + group.permissions.length,
      0
    );
    const selectedPermissionCount = permissions.length;

    return roles.filter((role) => {
      if (role.id === excludedRoleId) return false;
      const rolePermissionCount = role.permissions.includes("*")
        ? totalPermissionCount
        : role.permissions.length;
      return rolePermissionCount >= selectedPermissionCount;
    }).length;
  };

  const openAddRole = () => {
    createRoleMutation.reset();
    setSelectedRoleId(null);
    setIsPopupOpen(true);
  };

  const openEditRole = (role: PlatformRole) => {
    updateRoleMutation.reset();
    setSelectedRoleId(role.id);
    setIsPopupOpen(true);
  };

  const deleteRole = async (role: PlatformRole) => {
    const shouldDelete = await confirm({
      title: t("rolesDeleteTitle"),
      message: t("rolesDeleteMessage", { name: label(role) }),
      yesText: t("delete"),
      noText: t("cancel"),
    });
    if (shouldDelete) deleteRoleMutation.mutate(role.id);
  };

  return (
    <>
      <PlatformSettingsHeader activePage="access" />
      <ConfirmDialog {...dialogProps} />

      <div className="accessRolesLayout">
        <section className="platformSettingsCard rolesCard">
          <div className="rolesCardHeader">
            <span><h2>{t("usersRoles")}</h2><p>{t("rolesManageHelp")}</p></span>
            <button type="button" className="addRoleButton" onClick={openAddRole}>
              {RoleAddSVG}
              {t("rolesAdd")}
            </button>
          </div>

          {deleteRoleMutation.error ? (
            <p className="rolesMutationError" role="alert">
              {t("rolesDeleteFailed")}
            </p>
          ) : null}

          <div className="rolesTable" role="table" aria-label={t("rolesTableLabel")}>
            <div className="rolesTableHeader" role="row">
              <span role="columnheader">{t("rolesName")}</span>
              <span role="columnheader">{t("rolesUsers")}</span>
              <span role="columnheader">{t("usersActions")}</span>
            </div>
            {isRolesLoading ? (
              <div className="rolesTableState">
                <div className="uploadSpinner tiny" />
                <span>{t("rolesLoading")}</span>
              </div>
            ) : rolesError ? (
              <div className="errorBanner rolesTableState">
                <p>{t("rolesLoadFailed")}</p>
                <button type="button" onClick={() => void refetchRoles()}>{t("usersRetry")}</button>
              </div>
            ) : roles.length ? roles.map((role) => (
              <div className="rolesTableRow" role="row" key={role.id}>
                <span className="roleNameCell" role="cell">
                  <strong>{label(role)}</strong>
                  <small
                    className={`roleTypeBadge roleBadgeTooltip ${role.type.toLowerCase()}`}
                    data-tooltip={role.type === "System" ? t("rolesSystemHelp") : t("rolesCustomHelp")}
                    tabIndex={0}
                  >{t(role.type === "System" ? "rolesSystem" : "rolesCustom")}</small>
                  {role.isDefault ? (
                    <small
                      className="roleTypeBadge roleBadgeTooltip default"
                      data-tooltip={t("rolesDefaultHelp")}
                      tabIndex={0}
                    >{t("rolesDefaultBadge")}</small>
                  ) : null}
                </span>
                <strong className="roleUsersCell" role="cell">{role.users}</strong>
                <span className="roleActionsCell" role="cell">
                  <button type="button" className="edit" disabled={!role.canUpdate || updateRoleMutation.isPending} onClick={() => openEditRole(role)} aria-label={`${t("rolesEdit")}: ${label(role)}`}>
                    {RoleWrenchSVG}
                  </button>
                  <button type="button" className="delete" disabled={!role.canDelete || deleteRoleMutation.isPending} onClick={() => void deleteRole(role)} aria-label={`${t("delete")}: ${label(role)}`}>
                    {RoleDeleteSVG}
                  </button>
                </span>
              </div>
            )) : (
              <div className="rolesTableState">{t("rolesEmpty")}</div>
            )}
          </div>
          <p className="rolesTotal">{t("rolesTotal", { count: roles.length })}</p>
        </section>

        <Suspense fallback={<section className="platformSettingsCard roleOverviewCard" />}>
          <LazyRoleOverviewChart roles={roles} />
        </Suspense>
      </div>

      <RoleEditorModal
        open={isPopupOpen}
        role={selectedRole}
        permissionGroups={permissionGroups}
        isPermissionsLoading={isPermissionsLoading}
        permissionsError={permissionsError}
        onRetryPermissions={() => void refetchPermissions()}
        isSaving={selectedRole ? updateRoleMutation.isPending : createRoleMutation.isPending}
        saveError={selectedRole ? updateRoleMutation.error : createRoleMutation.error}
        onClose={() => {
          createRoleMutation.reset();
          updateRoleMutation.reset();
          setIsPopupOpen(false);
        }}
        onSave={(name, selectedPermissions, isDefault) => {
          if (selectedRole) {
            updateRoleMutation.mutate({
              roleId: selectedRole.id,
              deniedPermissions: selectedRole.deniedPermissions,
              name,
              permissions: selectedPermissions,
              position: calculateRolePosition(selectedPermissions, selectedRole.id),
              isDefault,
            });
            return;
          } else {
            createRoleMutation.mutate({
              name,
              permissions: selectedPermissions,
              position: calculateRolePosition(selectedPermissions),
            });
            return;
          }
        }}
      />
    </>
  );
}
