"use client";

import { memo, useState } from "react";
import { Cell, Pie, PieChart, ResponsiveContainer } from "recharts";
import { getRoleLabel } from "~/authorization/roleLabels";
import { useI18n } from "~/i18n";
import type { PlatformRole } from "./roleEditorModal";

const chartColors = [
  "var(--analyticsChart1)",
  "var(--analyticsChart2)",
  "var(--analyticsChart3)",
  "var(--analyticsChart4)",
  "var(--analyticsChart5)",
];

const RoleOverviewChart = memo(function RoleOverviewChart({
  roles,
}: {
  roles: PlatformRole[];
}) {
  const { t, locale } = useI18n();
  const label = (role: PlatformRole) => getRoleLabel(role.name, role.type === "System", t);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const totalUsers = roles.reduce((total, role) => total + role.users, 0);
  const activeRole = activeIndex === null ? null : roles[activeIndex];

  return (
    <section className="platformSettingsCard roleOverviewCard">
      <h2>{t("rolesOverview")}</h2>
      <div className="roleOverviewLayout">
        <div className="roleOverviewChart">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={roles}
                dataKey="users"
                nameKey="name"
                cx="50%"
                cy="50%"
                innerRadius="62%"
                outerRadius="92%"
                paddingAngle={1}
                cornerRadius={3}
                stroke="var(--background1)"
                strokeWidth={2}
                animationDuration={500}
                onMouseEnter={(_, index) => setActiveIndex(index)}
                onMouseLeave={() => setActiveIndex(null)}
              >
                {roles.map((role, index) => (
                  <Cell key={role.id} fill={chartColors[index % chartColors.length]} />
                ))}
              </Pie>
            </PieChart>
          </ResponsiveContainer>
          <div className="roleOverviewCenter">
            <strong>{activeRole?.users ?? totalUsers}</strong>
            <span>{activeRole ? label(activeRole) : t("rolesAssignments")}</span>
          </div>
        </div>

        <div className="roleOverviewLegend">
          {roles.map((role, index) => {
            const percentage = new Intl.NumberFormat(locale, {
              style: "percent",
              minimumFractionDigits: 1,
              maximumFractionDigits: 1,
            }).format(totalUsers > 0 ? role.users / totalUsers : 0);
            return (
              <div className="roleOverviewLegendItem" key={role.id}>
                <i style={{ backgroundColor: chartColors[index % chartColors.length] }} />
                <span>
                  <strong>{label(role)}</strong>
                  <small>
                    {role.users} ({percentage})
                  </small>
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
});

export default RoleOverviewChart;
