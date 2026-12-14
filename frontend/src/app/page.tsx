"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Loader2, Plus, Save, Edit3, X } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { authClient, useSession } from "@/lib/auth-client";
import { confirmLoggedIn } from "@/lib/session-ready";
import { useSessionStore } from "@/store/session-store";
import { sessionService } from "@/lib/api/session";
import { shouldRedirectToSites } from "@/lib/appliance";
import { dashboardService, DashboardCard, DashboardLayout } from "@/lib/api/dashboard";
import {
  compactLayout,
  cardPixelHeight,
  DEFAULT_HEIGHT,
  GRID_COLUMNS,
  ROW_UNIT,
  HOME_STARTER_CARDS,
} from "@/lib/dashboard-layout";
import { versionService, VersionCheckResponse } from "@/lib/api/version";
import { InterfaceStatisticsCard } from "@/components/dashboard/InterfaceStatisticsCard";
import { SystemInfoCard } from "@/components/dashboard/SystemInfoCard";
import { WireGuardPeersCard } from "@/components/dashboard/WireGuardPeersCard";
import { NetworkSpeedCard } from "@/components/dashboard/NetworkSpeedCard";
import { PppoeStatsCard } from "@/components/dashboard/PppoeStatsCard";
import { QoSStatsCard } from "@/components/dashboard/QoSStatsCard";
import { OpenVpnCard } from "@/components/dashboard/OpenVpnCard";
import { VrrpStatusCard } from "@/components/dashboard/VrrpStatusCard";
import { BgpStatusCard } from "@/components/dashboard/BgpStatusCard";
import { IpsecCard } from "@/components/dashboard/IpsecCard";
import { HardwareSensorsCard } from "@/components/dashboard/HardwareSensorsCard";
import { TransceiverHealthCard } from "@/components/dashboard/TransceiverHealthCard";
import { FirewallHitsCard } from "@/components/dashboard/FirewallHitsCard";
import { AddCardModal } from "@/components/dashboard/AddCardModal";
import { ConnectFirstInstance } from "@/components/dashboard/ConnectFirstInstance";
import {
  DndContext,
  DragEndEvent,
  DragStartEvent,
  DragOverlay,
  closestCorners,
  PointerSensor,
  useSensor,
  useSensors,
  useDroppable,
} from "@dnd-kit/core";
import {
  SortableContext,
  verticalListSortingStrategy,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ApiError } from "@/lib/types/api";
import { DashboardDataProvider } from "@/contexts/DashboardDataContext";

// Sortable card wrapper component
function SortableCard({ card, children }: { card: DashboardCard; children: React.ReactNode }) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
    isOver,
  } = useSortable({ id: card.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.3 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`h-full ${isDragging ? "cursor-grabbing" : "cursor-grab"} ${
        isOver ? "outline outline-1 outline-foreground outline-offset-2" : ""
      }`}
      {...attributes}
      {...listeners}
    >
      {children}
    </div>
  );
}

// Droppable column overlay (for drag targeting only)
function DroppableColumnOverlay({
  columnId,
  editMode,
  isDragging,
}: {
  columnId: string;
  editMode: boolean;
  hasCards: boolean;
  isDragging: boolean;
}) {
  const t = useTranslations("dashboard");
  const { setNodeRef, isOver } = useDroppable({ id: columnId });

  if (!editMode) return null;

  const columnNumber = parseInt(columnId.split("-")[1]) + 1;

  return (
    <div
      ref={setNodeRef}
      className={`relative h-full min-h-[800px] transition-colors ${
        isOver
          ? "bg-bg-2 border border-foreground"
          : isDragging
            ? "border border-dashed border-fg-3"
            : "border border-dashed border-line-2 bg-transparent"
      }`}
    >
      <div className={`flex flex-col items-center justify-center h-full font-mono text-xs uppercase tracking-[0.12em] pointer-events-none ${
        isDragging ? "text-fg-2" : "text-fg-4"
      }`}>
        <div>{t("page.column", { number: columnNumber })}</div>
        {isDragging && <div className="text-sm font-normal mt-2">{t("page.dropHere")}</div>}
      </div>
    </div>
  );
}

export default function Home() {
  const t = useTranslations("dashboard");
  const tc = useTranslations("common");
  const tm = useTranslations("miscLib");
  const router = useRouter();
  const [isChecking, setIsChecking] = useState(true);
  const { data: session, isPending } = useSession();
  const { activeSession, loadSession, appliance, error: sessionError, errorKey: sessionErrorKey } = useSessionStore();
  // null = not determined yet; true = no instance exists anywhere the user can see
  const [noInstances, setNoInstances] = useState<boolean | null>(null);

  // Dashboard state
  const [cards, setCards] = useState<DashboardCard[]>([]);
  const [editMode, setEditMode] = useState(false);
  const [addCardModalOpen, setAddCardModalOpen] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [saving, setSaving] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [canEditDashboard, setCanEditDashboard] = useState(false);
  const [versionInfo, setVersionInfo] = useState<VersionCheckResponse | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    })
  );

  // Load dashboard layout
  const loadDashboard = async () => {
    try {
      const response = await dashboardService.getLayout();
      if (response.exists && response.layout) {
        // Backfill span/height for cards saved before those fields existed,
        // then compact so legacy row-index positions reflow into the row-unit grid.
        const normalized = (response.layout.cards || []).map((card) => {
          const span =
            card.span ??
            (card.type === "interface-statistics" || card.type === "network-speed" ? 2 : 1);
          const height = card.height ?? DEFAULT_HEIGHT;
          return { ...card, span, height };
        });
        setCards(compactLayout(normalized));
      } else {
        // No saved layout yet: start from the home starter set instead of an empty page.
        setCards(compactLayout(HOME_STARTER_CARDS.map((card) => ({ ...card }))));
      }
    } catch (err) {
      // Extract error message for logging
      const errorMessage = (err as ApiError).message || (err as ApiError).message || (err as ApiError).message || "Unknown error";
      console.error("Failed to load dashboard layout:", errorMessage);
    }
  };

  useEffect(() => {
    const checkAndRedirect = async () => {
      if (isPending) {
        return;
      }

      if (!(await confirmLoggedIn(session, () => authClient.getSession()))) {
        try {
          const data = await sessionService.getOnboardingStatus();

          if (data.needs_onboarding) {
            console.log("[RootPage] Onboarding needed - redirecting to /onboarding");
            router.push("/onboarding");
          } else {
            console.log("[RootPage] Onboarding complete - redirecting to /login");
            router.push("/login");
          }
        } catch (err) {
          console.error("[RootPage] Failed to check onboarding status:", err);
          router.push("/login");
        }
        return;
      }

      await loadSession();

      const currentSession = useSessionStore.getState().activeSession;
      const appliance = useSessionStore.getState().appliance;
      if (!currentSession) {
        if (appliance) {
          setNoInstances(false);
          setIsChecking(false);
          return;
        }
        // Disconnected. Distinguish "no instance exists anywhere" (render the
        // zero-instance panel) from "instances exist but none is connected"
        // (send the user to the site manager to pick one).
        try {
          const sites = await sessionService.listSites();
          let instanceCount = 0;
          if (sites.length > 0) {
            const instanceLists = await Promise.all(
              sites.map((site) => sessionService.listInstances(site.id).catch(() => []))
            );
            instanceCount = instanceLists.reduce((sum, list) => sum + list.length, 0);
          }
          if (instanceCount === 0) {
            setNoInstances(true);
          } else if (shouldRedirectToSites(appliance, false)) {
            setNoInstances(false);
            router.push("/sites");
          }
        } catch {
          // Cannot determine - fall back to the site manager as before
          setNoInstances(false);
          if (shouldRedirectToSites(appliance, false)) {
            router.push("/sites");
          }
        }
        setIsChecking(false);
        return;
      }

      // Always try to load dashboard - the API will return empty if no layout exists
      await loadDashboard();

      // Check for version updates
      versionService.checkVersion().then(setVersionInfo).catch(() => {});

      // Check if user has permission to edit the dashboard layout
      try {
        const perms = await fetch("/api/vyos/permissions", { credentials: "include" });
        if (perms.ok) {
          const data = await perms.json();
          setCanEditDashboard(data["DASHBOARD"] === "WRITE");
        }
      } catch {
        // If permissions check fails, default to no edit access
      }

      setIsChecking(false);
    };

    checkAndRedirect();
  }, [router, session, isPending, loadSession]);

  if (isPending || isChecking) {
    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!activeSession) {
    if (noInstances) {
      return (
        <AppLayout allowWithoutInstance>
          <ConnectFirstInstance />
        </AppLayout>
      );
    }
    if (appliance) {
      return (
        <AppLayout allowWithoutInstance>
          <div className="flex min-h-[60vh] items-center justify-center p-8">
            <p className="text-sm text-muted-foreground text-center max-w-md">
              {(sessionErrorKey ? tm(sessionErrorKey) : sessionError) || t("routerUnreachable")}
            </p>
          </div>
        </AppLayout>
      );
    }
    // Instances exist but none is connected - redirect to /sites is in flight
    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  // Handler functions
  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(event.active.id as string);
  };

  const handleDragCancel = () => {
    setActiveId(null);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;

    setActiveId(null);

    if (!over) {
      return;
    }

    const activeCard = cards.find((c) => c.id === active.id);
    if (!activeCard) {
      return;
    }

    const cardSpan = activeCard.span || 1;
    let targetColumn = 0;
    // Tentative vertical position that steers compaction: a card dropped onto
    // another takes a slot just above it; a column-overlay drop goes to the top.
    let tentativePosition = 0;

    // Check if dropped on a column zone
    const columnMatch = over.id.toString().match(/^column-(\d+)$/);
    if (columnMatch) {
      targetColumn = parseInt(columnMatch[1]);
      tentativePosition = -1; // top of the column
    } else {
      // Check if dropped on another card
      const overCard = cards.find((c) => c.id === over.id);
      if (!overCard) {
        return;
      }

      // Don't do anything if dropping on itself
      if (activeCard.id === overCard.id) {
        return;
      }

      // Take the target card's column and insert just above its position.
      targetColumn = overCard.column;
      tentativePosition = overCard.position - 0.5;
    }

    // Clamp the start column so the card's span fits within the grid width.
    const maxStartColumn = GRID_COLUMNS - cardSpan;
    targetColumn = Math.min(Math.max(targetColumn, 0), maxStartColumn);

    const updatedCards = cards.map((c) =>
      c.id === activeCard.id ? { ...c, column: targetColumn, position: tentativePosition } : c
    );

    setCards(compactLayout(updatedCards));
    setHasUnsavedChanges(true);
  };

  const handleAddCard = (cardType: string) => {
    // Determine default span based on card type
    let defaultSpan = 1;
    if (cardType === "interface-statistics") {
      defaultSpan = 2;
    }
    if (cardType === "network-speed") {
      defaultSpan = 2;
    }
    if (cardType === "qos-statistics") {
      defaultSpan = 2;
    }
    if (cardType === "openvpn-status") {
      defaultSpan = 2;
    }
    if (cardType === "vrrp-status") {
      defaultSpan = 2;
    }
    if (cardType === "bgp-status") {
      defaultSpan = 2;
    }
    if (cardType === "ipsec-status") {
      defaultSpan = 2;
    }
    if (cardType === "firewall-hits") {
      defaultSpan = 2;
    }
    // system-info defaults to 1 column (already set above)

    // Append at the bottom of column 0 (large tentative position) and let
    // compaction settle it into the first free slot.
    const newCard: DashboardCard = {
      id: `card-${Date.now()}`,
      type: cardType,
      column: 0,
      position: Number.MAX_SAFE_INTEGER,
      span: defaultSpan,
      height: DEFAULT_HEIGHT,
    };

    setCards(compactLayout([...cards, newCard]));
    setHasUnsavedChanges(true);
  };

  const handleRemoveCard = (cardId: string) => {
    setCards(compactLayout(cards.filter((c) => c.id !== cardId)));
    setHasUnsavedChanges(true);
  };

  const handleCardSpanChange = (cardId: string, newSpan: number) => {
    setCards(
      compactLayout(
        cards.map((c) => (c.id === cardId ? { ...c, span: newSpan } : c))
      )
    );
    setHasUnsavedChanges(true);
  };

  const handleCardHeightChange = (cardId: string, newHeight: number) => {
    setCards(
      compactLayout(
        cards.map((c) => (c.id === cardId ? { ...c, height: newHeight } : c))
      )
    );
    setHasUnsavedChanges(true);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const layout: DashboardLayout = { cards };
      await dashboardService.saveLayout(layout);
      setHasUnsavedChanges(false);
    } catch (err) {
      console.error("Failed to save dashboard layout:", err);
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = async () => {
    // Reload the dashboard from the saved state, discarding changes
    await loadDashboard();
    setHasUnsavedChanges(false);
  };

  const handleCardConfigChange = (cardId: string, config: Record<string, unknown>) => {
    setCards((prev) =>
      prev.map((c) => (c.id === cardId ? { ...c, config } : c))
    );
    setHasUnsavedChanges(true);
  };

  const renderCard = (card: DashboardCard) => {
    const baseProps = {
      config: card.config,
      onRemove: editMode ? () => handleRemoveCard(card.id) : undefined,
      span: card.span || 1,
      onSpanChange: editMode ? (newSpan: number) => handleCardSpanChange(card.id, newSpan) : undefined,
      height: card.height ?? DEFAULT_HEIGHT,
      onHeightChange: editMode ? (newHeight: number) => handleCardHeightChange(card.id, newHeight) : undefined,
      onConfigChange: editMode
        ? (config: Record<string, unknown>) => handleCardConfigChange(card.id, config)
        : undefined,
    };

    switch (card.type) {
      case "interface-statistics":
        return <InterfaceStatisticsCard {...baseProps} />;
      case "system-info":
        return <SystemInfoCard {...baseProps} />;
      case "wireguard-peers":
        return <WireGuardPeersCard {...baseProps} />;
      case "network-speed":
        return <NetworkSpeedCard {...baseProps} />;
      case "pppoe-statistics":
        return <PppoeStatsCard {...baseProps} />;
      case "qos-statistics":
        return <QoSStatsCard {...baseProps} />;
      case "openvpn-status":
        return <OpenVpnCard {...baseProps} />;
      case "vrrp-status":
        return <VrrpStatusCard {...baseProps} />;
      case "bgp-status":
        return <BgpStatusCard {...baseProps} />;
      case "ipsec-status":
        return <IpsecCard {...baseProps} />;
      case "hardware-sensors":
        return <HardwareSensorsCard {...baseProps} />;
      case "transceiver-health":
        return <TransceiverHealthCard {...baseProps} />;
      case "firewall-hits":
        return <FirewallHitsCard {...baseProps} />;
      default:
        return null;
    }
  };

  // Explicit grid placement: a card occupies a rectangle of columns × row-units.
  const getGridStyle = (card: DashboardCard) => {
    const span = card.span || 1;
    const height = card.height ?? DEFAULT_HEIGHT;
    return {
      gridColumn: `${card.column + 1} / span ${span}`,
      gridRow: `${card.position + 1} / span ${height}`,
    };
  };

  // Extra SSE channels are fetched only while the card that needs them is on
  // the dashboard: each one costs the router an extra op per cycle. Computed
  // plainly, not memoized — this sits after Home's early returns, and
  // useDashboardSSE keys its connection on the joined names, not array identity.
  const streamInterests: string[] = [];
  if (cards.some((card) => card.type === "pppoe-statistics")) streamInterests.push("pppoe-sessions");
  if (cards.some((card) => card.type === "transceiver-health")) streamInterests.push("transceiver-health");
  if (cards.some((card) => card.type === "firewall-hits")) streamInterests.push("firewall-statistics");

  return (
    <AppLayout>
      <div className="px-9 py-[22px]">
        <div className="mb-[22px]">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-[30px] leading-[1.15] tracking-[-0.015em] text-foreground">{t("page.title")}</h1>
              <p className="text-fg-3 text-sm mt-1.5">
                {t("page.subtitle")}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {canEditDashboard && (
                <>
                  {hasUnsavedChanges && (
                    <>
                      <Button variant="outline" onClick={handleCancel} disabled={saving}>
                        <X className="h-4 w-4 mr-2" />
                        {tc("cancel")}
                      </Button>
                      <Button onClick={handleSave} disabled={saving}>
                        <Save className="h-4 w-4 mr-2" />
                        {saving ? tc("saving") : t("page.saveLayout")}
                      </Button>
                    </>
                  )}
                  {editMode && (
                    <Button onClick={() => setAddCardModalOpen(true)}>
                      <Plus className="h-4 w-4 mr-2" />
                      {t("page.addCard")}
                    </Button>
                  )}
                  <Button
                    variant={editMode ? "default" : "outline"}
                    onClick={() => setEditMode(!editMode)}
                  >
                    {editMode ? (
                      <>
                        <X className="h-4 w-4 mr-2" />
                        {t("page.exitEdit")}
                      </>
                    ) : (
                      <>
                        <Edit3 className="h-4 w-4 mr-2" />
                        {t("page.editDashboard")}
                      </>
                    )}
                  </Button>
                </>
              )}
            </div>
          </div>

          {/* Beta Information Card */}
          <div className="mt-[22px] border-y border-line py-2.5">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 font-mono text-xs text-fg-3">
              <span className="text-[11px] uppercase tracking-[0.12em] text-fg-2">{t("page.openBeta")}</span>

              <div className="contents">
                {versionInfo && (
                  <div className="flex items-center gap-2">
                                        <span>
                      v{versionInfo.current_version}
                    </span>
                    {versionInfo.environment === "dev" && (
                      <span className="border border-line-2 px-[5px] py-[3px] text-[10px] leading-[10px] uppercase tracking-[0.1em] text-warn">
                        dev
                      </span>
                    )}
                  </div>
                )}

                {versionInfo?.update_available && (
                  <a
                    href={versionInfo.release_url ?? "#"}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-2 text-foreground hover:underline underline-offset-4"
                  >
                    <span className="h-[7px] w-[7px] rounded-full bg-ok" />
                    {t("page.updateAvailable", { version: versionInfo.latest_version ?? "" })}
                  </a>
                )}

                <div className="flex items-center gap-2">
                                    <span>{t("page.developmentBy")}</span>
                  <a
                    href="https://github.com/Community-VyProjects/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-fg-2 hover:text-foreground underline underline-offset-4 decoration-line-2"
                  >
                    VyProjects Org
                  </a>
                </div>

                <div className="flex items-center gap-2">
                                    <a
                    href="https://vyprojects.org"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-fg-2 hover:text-foreground underline underline-offset-4 decoration-line-2"
                  >
                    {t("page.website")}
                  </a>
                </div>

                <div className="flex items-center gap-2">
                                    <span>{t("page.joinOur")}</span>
                  <a
                    href="https://discord.gg/4mE6QsZtKm"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-fg-2 hover:text-foreground underline underline-offset-4 decoration-line-2"
                  >
                    Discord
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Dashboard Grid */}
        <DashboardDataProvider interests={streamInterests}>
        {cards.length === 0 && !editMode ? (
          <div className="text-center py-12">
            <p className="text-muted-foreground mb-4">
              {canEditDashboard
                ? t("page.emptyEditable")
                : t("page.empty")}
            </p>
          </div>
        ) : (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCorners}
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
            onDragCancel={handleDragCancel}
          >
            {/* Wrapper for grid and overlays */}
            <div className="relative">
              {/* Main grid with explicit card placement */}
              <div
                className="grid grid-cols-3 gap-[14px] relative z-10 pointer-events-none"
                style={{ gridAutoRows: `${ROW_UNIT}px` }}
              >
                <SortableContext
                  items={cards.map((c) => c.id)}
                  strategy={verticalListSortingStrategy}
                >
                  {/* Render cards with explicit grid placement */}
                  {cards.map((card) => {
                    const cardElement = editMode ? (
                      <SortableCard key={card.id} card={card}>
                        {renderCard(card)}
                      </SortableCard>
                    ) : (
                      <div key={card.id} className="h-full">{renderCard(card)}</div>
                    );

                    return (
                      <div
                        key={card.id}
                        className="pointer-events-auto"
                        style={getGridStyle(card)}
                      >
                        {cardElement}
                      </div>
                    );
                  })}
                </SortableContext>
              </div>

              {/* Droppable column overlays (always visible in edit mode) */}
              {editMode && (
                <div className={`absolute inset-0 grid grid-cols-3 gap-[14px] z-0 ${activeId ? 'pointer-events-auto' : 'pointer-events-none'}`}>
                  <DroppableColumnOverlay
                    columnId="column-0"
                    editMode={editMode}
                    hasCards={cards.some(c => c.column === 0)}
                    isDragging={!!activeId}
                  />
                  <DroppableColumnOverlay
                    columnId="column-1"
                    editMode={editMode}
                    hasCards={cards.some(c => c.column === 1)}
                    isDragging={!!activeId}
                  />
                  <DroppableColumnOverlay
                    columnId="column-2"
                    editMode={editMode}
                    hasCards={cards.some(c => c.column === 2)}
                    isDragging={!!activeId}
                  />
                </div>
              )}
            </div>

            {/* Drag Overlay - Shows the card being dragged */}
            <DragOverlay>
              {activeId ? (
                <div
                  className="opacity-80 cursor-grabbing"
                  style={{
                    height: cardPixelHeight(
                      cards.find((c) => c.id === activeId)?.height ?? DEFAULT_HEIGHT
                    ),
                  }}
                >
                  {renderCard(cards.find((c) => c.id === activeId)!)}
                </div>
              ) : null}
            </DragOverlay>
          </DndContext>
        )}

        {/* Add Card Modal */}
        <AddCardModal
          open={addCardModalOpen}
          onOpenChange={setAddCardModalOpen}
          onAddCard={handleAddCard}
        />
        </DashboardDataProvider>
      </div>
    </AppLayout>
  );
}
