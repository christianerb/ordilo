"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { FamilyWeek } from "@/components/ordilo/family-week/week-client";
import { CalendarDays, ListChecks, Plus, CookingPot } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AnimatedNumber } from "@/components/ordilo/animated-number";
import { OrdiloFilterTabs } from "@/components/ordilo/ordilo-filter-tabs";
import { PlannerActionsProvider, usePlannerActions } from "./planner-actions-context";

type PlannerViewId = "aufgaben" | "planer" | "woche";

function getPlannerView(tab: string | null): PlannerViewId {
  if (tab === "woche") return "woche";
  return tab === "planer" ? "planer" : "aufgaben";
}

function getPlannerHref(view: PlannerViewId): string {
  if (view === "woche") return "/aufgaben?tab=woche";
  return view === "planer" ? "/aufgaben?tab=planer" : "/aufgaben";
}

/**
 * The Familienplaner page shell: page heading with the primary create
 * action on the right, plus one of the two views — "Aufgaben" (default)
 * or "Planer" (?tab=planer). The URL is the source of truth and the
 * local switcher makes the two closely related views visible on the page,
 * alongside their deep links in navigation.
 *
 * The header button opens the create sheet of whichever view is active;
 * the view clients register their handler through PlannerActionsContext
 * because the sheets (and their state) live inside them.
 */
export function PlannerView({
  tasks,
  actor,
  calendar,
  familyId,
}: {
  actor?: string | null;
  tasks: ReactNode;
  calendar: ReactNode;
  familyId: string | null;
}) {
  const router = useRouter();
  const query=useSearchParams();
  const area=query.get("bereich"),date=query.get("datum");
  const routeView = getPlannerView(query.get("tab"));
  const [view, setView] = useState<PlannerViewId>(routeView);
  const [renderedRouteView, setRenderedRouteView] = useState(routeView);
  // Switch the visible client view before the URL navigation reaches the
  // server. Later deep links and browser back/forward still reconcile to
  // the URL, just like the immediate switcher in Meine Ablage.
  if (routeView !== renderedRouteView) {
    setRenderedRouteView(routeView);
    setView(routeView);
  }
  const showPlaner = view === "planer";

  return (
    <PlannerActionsProvider>
      <PlannerHeader
        view={view}
        withWeek={!!actor && !!familyId}
        familyId={familyId}
        onViewChange={(nextView) => {
          if (nextView === view) return;
          setView(nextView);
          router.push(getPlannerHref(nextView));
        }}
      />
      {view === "woche" && familyId && actor ? (
        <FamilyWeek key={[familyId,actor,date,area].join("-")} date={date} area={area} actor={actor} family={familyId} />
      ) : showPlaner ? (
        calendar
      ) : (
        tasks
      )}
    </PlannerActionsProvider>
  );
}

function PlannerHeader({
  view,
  withWeek,
  familyId,
  onViewChange,
}: {
  view: PlannerViewId;
  withWeek: boolean;
  familyId: string | null;
  onViewChange: (view: PlannerViewId) => void;
}) {
  const { openCreate, openCount } = usePlannerActions();
  const showPlaner = view === "planer";

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <h1 className="truncate text-2xl font-semibold tracking-tight text-[var(--petrol)]">
            Familienplaner
          </h1>
          {view === "aufgaben" && openCount !== null && (
            <span
              className="shrink-0 text-sm text-muted-foreground tabular-nums"
              data-testid="planner-open-count"
            >
              <AnimatedNumber value={openCount} /> offen
            </span>
          )}
        </div>
        {familyId && view !== "woche" && (
          <Button
            size="icon"
            onClick={openCreate}
            aria-label={showPlaner ? "Neuer Termin" : "Neue Aufgabe"}
            title={showPlaner ? "Neuer Termin" : "Neue Aufgabe"}
            className="size-11 shrink-0 rounded-full"
            data-testid="planner-create-button"
          >
            <Plus className="size-5" aria-hidden="true" />
          </Button>
        )}
      </div>

      <OrdiloFilterTabs
        value={view}
        onChange={onViewChange}
        ariaLabel="Ansicht im Familienplaner"
        tabs={[
          { key: "aufgaben", label: "Aufgaben", icon: ListChecks },
          { key: "planer", label: "Planer", icon: CalendarDays },
          ...(withWeek ? [{ key: "woche" as const, label: "Woche", icon: CookingPot }] : []),
        ]}
        testId="planner-view-switcher"
        className={withWeek ? "w-full max-w-[25rem] flex-none" : "w-full max-w-[17rem] flex-none"}
      />
    </div>
  );
}
