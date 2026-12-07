import { lazy, Suspense } from "react";
import { useLocalizedPageTitle } from "~/hooks/useLocalizedPageTitle";
import { useAuthorization } from "~/authorization/authorization";
import { P } from "~/authorization/permissions";
import { useSearchParams } from "react-router";
import PlatformSidebar from "~/components/platformPage/sidebar/platformSidebar";
import Loader from "~/components/loaders/loader";
import type { PlatformSettingsPageKey } from "~/components/platformPage/settingsPages/platformSettingsHeader";

const AdvancedSettings = lazy(() => import("~/components/platformPage/settingsPages/advancedSettings"));
const AccessAndRoles = lazy(() => import("~/components/platformPage/settingsPages/accessAndRoles"));
const BrandingAndAppearance = lazy(() => import("~/components/platformPage/settingsPages/brandingAndAppearance"));
const HomepageConfiguration = lazy(() => import("~/components/platformPage/settingsPages/homepageConfiguration"));

const isSettingsPage = (value: string | null): value is PlatformSettingsPageKey =>
  value === "branding" || value === "homepage" || value === "access" || value === "advanced";

export default function PlatformSettingsPage() {
  useLocalizedPageTitle("platformSettings");
  const { isOwner } = useAuthorization();
  const [searchParams] = useSearchParams();
  const pageParam = searchParams.get("page");
  const activePage: PlatformSettingsPageKey = isOwner && isSettingsPage(pageParam) ? pageParam : isOwner ? "branding" : "access";

  return (
    <main className="myVideos videoAnalyticsPage platformPage platformSettingsPage">
      <PlatformSidebar />

      <div className="content libraryContent">
        <div className="holder libraryShell videoAnalyticsShell platformSettingsShell">
          <Suspense fallback={<Loader />}>
            {activePage === "branding" && <BrandingAndAppearance />}
            {activePage === "homepage" && <HomepageConfiguration />}
            {activePage === "access" && <AccessAndRoles />}
            {activePage === "advanced" && <AdvancedSettings />}
          </Suspense>
        </div>
      </div>
    </main>
  );
}
