"use client";

import SearchPage from "~/components/searchPage/searchPage";
import { FramedPage } from "../../page-shell";

export default function Page() {
  return (
    <FramedPage guard="public">
      <SearchPage />
    </FramedPage>
  );
}
