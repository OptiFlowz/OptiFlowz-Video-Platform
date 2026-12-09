import { useI18n } from "~/i18n";
import { useId, useState, useMemo, useRef, useEffect, useLayoutEffect, memo } from "react";
import { useQuery } from "@tanstack/react-query";
import { VideoSectionHeading } from "../shared/videoSectionHeading";
import { PeopleSVG } from "~/constants";
import { fetchFn } from "~/API";
import { getToken } from "~/auth/session";

export interface Contributor {
  id: string;
  name: string;
  image_url?: string;
}

interface ContributorSearchProps {
  label: string;
  selectedContributors: Contributor[];
  onAdd: (contributor: Contributor) => void;
  onRemove: (id: string) => void;
  placeholder?: string;
}

function ContributorSearch({
  label,
  selectedContributors,
  onAdd,
  onRemove,
  placeholder,
}: ContributorSearchProps) {
  const { t } = useI18n();
  const inputId = useId();
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const [token, setToken] = useState<string | undefined>(undefined);
  const myHeaders = useRef(new Headers());
  const containerRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const parsedToken = getToken();
    if (parsedToken) {
      setToken(parsedToken);
      myHeaders.current.set("Authorization", `Bearer ${parsedToken}`);
    }
  }, []);

  // Debounce search query
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query);
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  // Close dropdown when clicking outside
  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isOpen]);

  const { data, isLoading } = useQuery({
    queryKey: ["contributors-search", token, debouncedQuery],
    queryFn: () =>
      fetchFn<{ people: Contributor[] }>({
        route: `api/people/search?q=${encodeURIComponent(debouncedQuery)}`,
        options: { method: "GET", headers: myHeaders.current },
      }),
    enabled: !!token && debouncedQuery.length >= 2,
  });

  const selectedIdSet = useMemo(
    () => new Set(selectedContributors.map((c) => c.id)),
    [selectedContributors],
  );

  const handleSelect = (contributor: Contributor) => {
    if (!selectedIdSet.has(contributor.id)) {
      onAdd(contributor);
    }
    setQuery("");
    setIsOpen(false);
  };

  const filteredResults = useMemo(
    () => data?.people?.filter((person) => !selectedIdSet.has(person.id)) ?? [],
    [data?.people, selectedIdSet],
  );

  return (
    <div className="formGroup" ref={containerRef}>
      <VideoSectionHeading as="label" htmlFor={inputId} icon={PeopleSVG}>{label}</VideoSectionHeading>
      <div className="contributorSearchContainer">
        <div className="selectedContributors">
          {selectedContributors.map((contributor) => (
            <span key={contributor.id} className="contributorChip">
              {contributor.image_url && (
                <img
                  src={contributor.image_url}
                  alt={contributor.name}
                  className="contributorChipImage"
                />
              )}
              {contributor.name}
              <button
                type="button"
                className="removeContributorBtn"
                onClick={() => onRemove(contributor.id)}
              >
                ×
              </button>
            </span>
          ))}
          <input id={inputId}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setIsOpen(true);
            }}
            onFocus={() => setIsOpen(true)}
            placeholder={placeholder ?? t("searchPlaceholder")}
            className="contributorInput"
          />
        </div>

        {isOpen && debouncedQuery.length >= 2 && (
          <div className="contributorDropdown">
            {isLoading ? (
              <div className="dropdownItem loading">{t("editorSearching")}</div>
            ) : filteredResults.length > 0 ? (
              filteredResults.map((person) => (
                <button
                  key={person.id}
                  type="button"
                  className="dropdownItem"
                  onClick={() => handleSelect(person)}
                >
                  {person.image_url && (
                    <img
                      src={person.image_url}
                      alt={person.name}
                      className="dropdownItemImage"
                    />
                  )}
                  <span>{person.name}</span>
                </button>
              ))
            ) : (
              <div className="dropdownItem noResults">{t("noResultsTitle")}</div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default memo(ContributorSearch);
