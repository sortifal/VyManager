"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/toaster";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Building2,
  Loader2,
  AlertCircle,
  RefreshCw,
  Plus,
  Search,
  ChevronRight,
  Server,
  MoreVertical,
  Pencil,
  Trash2,
  LogOut,
  Download,
  LayoutGrid,
  Table,
} from "lucide-react";
import { useSession } from "@/lib/auth-client";
import { signOutFully } from "@/lib/logout";
import { Site, Instance, sessionService } from "@/lib/api/session";
import { useSessionStore } from "@/store/session-store";
import { useOrgStore } from "@/store/org-store";
import { OrgSwitcher } from "@/components/organizations/OrgSwitcher";
import { InstanceCard } from "@/components/sites/InstanceCard";
import { InstanceTableView } from "@/components/sites/InstanceTableView";
import { SiteUpdatesPanel } from "@/components/sites/SiteUpdatesPanel";
import { useSiteUpdates } from "@/hooks/useSiteUpdates";
import { reachabilityOf } from "@/lib/api/system-updates";
import { SiteModal } from "@/components/sites/SiteModal";
import { DeleteSiteModal } from "@/components/sites/DeleteSiteModal";
import { InstanceModal } from "@/components/sites/InstanceModal";
import { MoveInstanceModal } from "@/components/sites/MoveInstanceModal";
import { DeleteInstanceModal } from "@/components/sites/DeleteInstanceModal";
import { isSystemAdministrator } from "@/components/sites/sites-form";
import { BackupRestoreModal } from "@/components/session/BackupRestoreModal";
import { UserManagement } from "@/components/user-management/UserManagement";
import { AuthenticationSettings } from "@/components/authentication/AuthenticationSettings";
import { OrgManagement } from "@/components/organizations/OrgManagement";
import { ApiTokensPanel } from "@/components/tokens/ApiTokensPanel";
import { ThemeSelector } from "@/components/ui/theme-selector";
import { LanguageSelector } from "@/components/ui/language-selector";
import { cn } from "@/lib/utils";
import { ApiError } from "@/lib/types/api";
import { hideSiteInventory } from "@/lib/appliance";

type NavSection = "sites" | "user-management" | "authentication" | "api-tokens" | "organizations";

export default function SitesPage() {
  const router = useRouter();
  const t = useTranslations("sites");

  // Auth session
  const { data: session } = useSession();

  // Zustand store
  const { activeSession, loadSession, connectToInstance, disconnectFromInstance, appliance } =
    useSessionStore();
  const [modeReady, setModeReady] = useState(false);

  // Organization context (org UI is suppressed for single-team deployments)
  const { orgUiVisible, activeOrgId, loaded: orgsLoaded, loadOrganizations } =
    useOrgStore();

  // Navigation state
  const [selectedSection, setSelectedSection] = useState<NavSection>("sites");
  const [selectedSite, setSelectedSite] = useState<Site | null>(null);

  // Local state
  const [sites, setSites] = useState<Site[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [instanceSearchQuery, setInstanceSearchQuery] = useState("");
  const [instanceViewMode, setInstanceViewMode] = useState<"cards" | "table">("cards");

  // Instance state
  const [instances, setInstances] = useState<Instance[]>([]);
  const [instancesLoading, setInstancesLoading] = useState(false);

  // Site-wide update/reachability fan-out (shared by the rollup panel and the
  // per-instance cards/table so the routers are only polled once).
  const {
    summary: updatesSummary,
    loading: updatesLoading,
    error: updatesError,
    refresh: refreshUpdates,
    statusById: updatesStatusById,
  } = useSiteUpdates(selectedSite?.id ?? null);

  const reachabilityFor = useCallback(
    (instanceId: string) => reachabilityOf(updatesStatusById.get(instanceId)),
    [updatesStatusById]
  );

  // Modal states
  const [createSiteOpen, setCreateSiteOpen] = useState(false);
  const [deleteSiteOpen, setDeleteSiteOpen] = useState(false);
  const [siteToEdit, setSiteToEdit] = useState<Site | null>(null);
  const [siteToDelete, setSiteToDelete] = useState<Site | null>(null);
  const [instanceCount, setInstanceCount] = useState(0);

  // Instance modals
  const [createInstanceOpen, setCreateInstanceOpen] = useState(false);
  const [editInstanceOpen, setEditInstanceOpen] = useState(false);
  const [moveInstanceOpen, setMoveInstanceOpen] = useState(false);
  const [deleteInstanceOpen, setDeleteInstanceOpen] = useState(false);
  const [selectedInstance, setSelectedInstance] = useState<Instance | null>(null);

  // Full backup / restore
  const [backupRestoreOpen, setBackupRestoreOpen] = useState(false);

  // Load the caller's organizations first; sites load (and reload) keyed on
  // the active org so a multi-org user's site list is org-scoped.
  useEffect(() => {
    loadOrganizations();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (orgsLoaded) loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orgsLoaded, activeOrgId]);

  // Auto-select first site when sites load
  useEffect(() => {
    if (sites.length > 0 && !selectedSite) {
      setSelectedSite(sites[0]);
    }
  }, [sites, selectedSite]);

  // Load instances when site is selected
  useEffect(() => {
    if (selectedSite) {
      loadInstances(selectedSite.id);
    } else {
      setInstances([]);
    }
  }, [selectedSite]);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [sitesData] = await Promise.all([
        sessionService.listSites(),
        loadSession(),
      ]);
      setSites(sitesData);
    } catch (err) {
      setError((err as ApiError).message || t("page.loadDataFailed"));
    } finally {
      setLoading(false);
      setModeReady(true);
    }
  };

  const loadInstances = async (siteId: string) => {
    setInstancesLoading(true);
    try {
      const data = await sessionService.listInstances(siteId);
      setInstances(data);
    } catch (err) {
      console.error("Error loading instances:", err);
      setInstances([]);
    } finally {
      setInstancesLoading(false);
    }
  };

  const handleConnect = async (instanceId: string) => {
    await connectToInstance(instanceId);
    // Redirect to dashboard on successful connection
    router.push("/");
    // Note: If connection fails, error will propagate to InstanceCard component
  };

  const handleDisconnect = async () => {
    await disconnectFromInstance();
  };

  const handleEditSite = (site: Site) => {
    setCreateSiteOpen(false);
    setSiteToEdit(site);
  };

  const handleDeleteSite = async (site: Site) => {
    // Count instances for this site
    try {
      const instances = await sessionService.listInstances(site.id);
      setInstanceCount(instances.length);
    } catch {
      setInstanceCount(0);
    }
    setSiteToDelete(site);
    setDeleteSiteOpen(true);
  };

  const handleLogout = async () => {
    await signOutFully(activeSession ? () => disconnectFromInstance() : undefined);
    router.push("/login");
    router.refresh();
  };

  const handleEditInstance = (instance: Instance) => {
    setSelectedInstance(instance);
    setEditInstanceOpen(true);
  };

  const handleMoveInstance = (instance: Instance) => {
    setSelectedInstance(instance);
    setMoveInstanceOpen(true);
  };

  const handleDeleteInstance = (instance: Instance) => {
    setSelectedInstance(instance);
    setDeleteInstanceOpen(true);
  };

  const handleSiteSuccess = () => {
    loadData();
  };

  const handleInstanceSuccess = () => {
    if (selectedSite) {
      loadInstances(selectedSite.id);
    }
    loadSession();
  };

  const handleRestored = () => {
    loadData();
  };

  useEffect(() => {
    if (!modeReady) return;
    if (hideSiteInventory(appliance)) {
      router.replace("/administration");
    }
  }, [modeReady, appliance, router]);

  const filteredSites = sites.filter((site) => {
    const query = searchQuery.toLowerCase();
    return (
      site.name.toLowerCase().includes(query) ||
      site.description?.toLowerCase().includes(query)
    );
  });

  const filteredInstances = instances.filter((instance) => {
    const query = instanceSearchQuery.toLowerCase();
    return (
      instance.name.toLowerCase().includes(query) ||
      instance.host.toLowerCase().includes(query) ||
      instance.description?.toLowerCase().includes(query)
    );
  });

  if (!modeReady || hideSiteInventory(appliance)) {
    return null;
  }

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      {/* Left Navigation */}
      <div className="w-[232px] shrink-0 border-r border-line bg-background flex flex-col h-full">
          {/* Brand: wordmark + kicker */}
          <div className="border-b border-line px-[22px] py-[22px]">
            <div className="ds-wordmark text-foreground">{t("page.title")}</div>
            <div className="ds-kicker mt-2">{t("page.subtitle")}</div>
          </div>

          {/* Navigation: numbered, square, hairline-bordered active item */}
          <ScrollArea className="flex-1 px-2.5">
            <nav className="flex flex-col gap-0.5 py-[14px]">
              {orgUiVisible && (
                <div className="pb-2">
                  <OrgSwitcher />
                </div>
              )}
              {([
                ["sites", t("page.navSites")],
                ["user-management", t("page.navUserManagement")],
                ["authentication", t("page.navAuthentication")],
                ["api-tokens", t("page.navApiTokens")],
                ...(isSystemAdministrator(session?.user)
                  ? ([["organizations", t("page.navOrganizations")]] as const)
                  : []),
              ] as const).map(([section, label], index) => (
                <button
                  key={section}
                  onClick={() => setSelectedSection(section)}
                  className={cn(
                    "flex w-full items-center gap-3 border px-3 py-[9px] text-left text-sm transition-colors",
                    selectedSection === section
                      ? "border-line-2 bg-bg-2 text-foreground"
                      : "border-transparent text-fg-2 hover:text-foreground"
                  )}
                >
                  <span className={cn("ds-num", selectedSection === section && "text-fg-2")}>
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  {label}
                </button>
              ))}
            </nav>
          </ScrollArea>

          {/* Preferences */}
          <div className="border-t border-line px-2.5 py-2.5 space-y-1.5">
            <ThemeSelector />
            <LanguageSelector />
          </div>

          {/* User + log out */}
          <div className="flex items-center gap-2 border-t border-line px-[22px] py-2.5">
            <div className="min-w-0 flex-1">
              <p className="truncate font-mono text-xs text-fg-2">
                {session?.user?.name || session?.user?.email || t("page.userFallback")}
              </p>
              {isSystemAdministrator(session?.user) && (
                <p className="truncate font-mono text-[11px] text-fg-4">
                  {t("page.systemAdministrator")}
                </p>
              )}
            </div>
            <Button
              onClick={handleLogout}
              variant="ghost"
              size="icon-sm"
              className="shrink-0"
              title={t("page.logout")}
            >
              <LogOut className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        {/* Middle Submenu - Site List */}
        {selectedSection === "sites" && (
          <div className="w-80 border-r border-line bg-background flex flex-col h-full">
            <div className="p-6 pb-4">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="text-lg text-foreground">{t("page.sitesHeading")}</h2>
                  <p className="text-sm text-muted-foreground mt-1">
                    {t("page.siteCount", { count: sites.length })}
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="icon"
                  onClick={loadData}
                  disabled={loading}
                  className="h-8 w-8"
                >
                  <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
                </Button>
              </div>

              {/* Search */}
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder={t("page.searchSites")}
                  className="pl-9"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>

              {/* Add Site Button */}
              <Button
                variant="outline"
                className="w-full mt-3 gap-2"
                onClick={() => {
                  setSiteToEdit(null);
                  setCreateSiteOpen(true);
                }}
              >
                <Plus className="h-4 w-4" />
                {t("page.addSite")}
              </Button>

              {/* Backup & Restore */}
              <div className="mt-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full gap-2"
                  onClick={() => setBackupRestoreOpen(true)}
                >
                  <Download className="h-3 w-3" />
                  {t("page.backupRestore")}
                </Button>
              </div>
            </div>

            <Separator />

            {/* Site List */}
            <ScrollArea className="flex-1 px-3">
              {loading ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                </div>
              ) : error ? (
                <div className="p-4">
                  <div className="flex items-center gap-2 text-destructive text-sm">
                    <AlertCircle className="h-4 w-4" />
                    <span>{t("page.loadSitesFailed")}</span>
                  </div>
                </div>
              ) : filteredSites.length === 0 ? (
                <div className="p-4 text-center">
                  <p className="text-sm text-muted-foreground">
                    {searchQuery ? t("page.noSitesFound") : t("page.noSitesYet")}
                  </p>
                </div>
              ) : (
                <div className="space-y-1 py-3">
                  {filteredSites.map((site, idx) => (
                    <div key={site.id}>
                    {orgUiVisible && site.org_name &&
                      (idx === 0 ||
                        filteredSites[idx - 1].org_name !== site.org_name) && (
                        <div className="flex items-center gap-1.5 px-2 pt-3 pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          <Building2 className="h-3 w-3" />
                          {site.org_name}
                        </div>
                      )}
                    <div
                      className={cn(
                        "w-full rounded-lg transition-all relative group",
                        selectedSite?.id === site.id
                          ? "bg-accent text-accent-foreground shadow-sm"
                          : "hover:bg-accent/50"
                      )}
                    >
                      <button
                        onClick={() => setSelectedSite(site)}
                        className="w-full text-left px-3 py-3 pr-10"
                      >
                        <div className="flex items-start gap-3">
                          <div className={cn(
                            "mt-0.5 rounded-md p-1.5",
                            selectedSite?.id === site.id ? "bg-primary/10" : "bg-muted"
                          )}>
                            <Building2 className={cn(
                              "h-4 w-4",
                              selectedSite?.id === site.id ? "text-primary" : "text-muted-foreground"
                            )} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <span className="font-medium text-sm truncate">
                                {site.name}
                              </span>
                              {selectedSite?.id === site.id && (
                                <ChevronRight className="h-4 w-4 text-primary flex-shrink-0" />
                              )}
                            </div>
                            {site.description && (
                              <p className="text-xs text-muted-foreground truncate">
                                {site.description}
                              </p>
                            )}
                          </div>
                        </div>
                      </button>

                      {/* Site Management Dropdown */}
                      {site.role === "ADMIN" && (
                        <div className="absolute top-2 right-2">
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 w-7 p-0 opacity-0 group-hover:opacity-100 transition-opacity"
                              >
                                <MoreVertical className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleEditSite(site);
                                }}
                              >
                                <Pencil className="h-4 w-4 mr-2" />
                                {t("editSite")}
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDeleteSite(site);
                                }}
                                className="text-destructive focus:text-destructive"
                              >
                                <Trash2 className="h-4 w-4 mr-2" />
                                {t("deleteSite")}
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      )}
                    </div>
                    </div>
                  ))}
                </div>
              )}
            </ScrollArea>
          </div>
        )}

        {/* Right Main Content - Instances */}
        <div className="flex-1 flex flex-col">
          {selectedSection === "sites" && selectedSite ? (
            <>
              {/* Header */}
              <div className="p-6 pb-4 border-b border-border">
                <div className="flex items-start justify-between mb-4">
                  <div className="flex-1">
                    <h1 className="text-[24px] tracking-[-0.015em] text-foreground">
                      {selectedSite.name}
                    </h1>
                    {selectedSite.description && (
                      <p className="text-sm text-muted-foreground mt-2">
                        {selectedSite.description}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {selectedSite.role === "ADMIN" && (
                      <Button
                        className="gap-2"
                        onClick={() => setCreateInstanceOpen(true)}
                      >
                        <Plus className="h-4 w-4" />
                        {t("addInstance")}
                      </Button>
                    )}
                  </div>
                </div>

                {/* Updates rollup */}
                {instances.length > 0 && (
                  <div className="mb-3">
                    <SiteUpdatesPanel
                      summary={updatesSummary}
                      loading={updatesLoading}
                      error={updatesError}
                      onRefresh={refreshUpdates}
                    />
                  </div>
                )}

                {/* Search and View Toggle */}
                {instances.length > 0 && (
                  <div className="flex items-center gap-3">
                    {/* Search Input */}
                    <div className="relative flex-1 max-w-sm">
                      <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        placeholder={t("page.searchInstances")}
                        className="pl-9"
                        value={instanceSearchQuery}
                        onChange={(e) => setInstanceSearchQuery(e.target.value)}
                      />
                    </div>

                    {/* View Toggle */}
                    <div className="flex items-center gap-1 rounded-lg border border-border p-1">
                      <Button
                        variant={instanceViewMode === "cards" ? "secondary" : "ghost"}
                        size="sm"
                        className="h-8 px-3"
                        onClick={() => setInstanceViewMode("cards")}
                      >
                        <LayoutGrid className="h-4 w-4" />
                      </Button>
                      <Button
                        variant={instanceViewMode === "table" ? "secondary" : "ghost"}
                        size="sm"
                        className="h-8 px-3"
                        onClick={() => setInstanceViewMode("table")}
                      >
                        <Table className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                )}
              </div>

              {/* Instances Grid/Table */}
              <div className="flex-1 overflow-auto p-6">
                {instancesLoading ? (
                  <div className="flex items-center justify-center py-12">
                    <Loader2 className="h-8 w-8 animate-spin text-primary" />
                  </div>
                ) : instances.length === 0 ? (
                  <div className="flex items-center justify-center py-12">
                    <div className="text-center">
                      <Server className="h-16 w-16 mx-auto text-muted-foreground mb-4" />
                      <h3 className="text-lg text-foreground mb-2">
                        {t("page.noInstances")}
                      </h3>
                      <p className="text-sm text-muted-foreground mb-6">
                        {t("page.noInstancesDescription")}
                      </p>
                      {selectedSite.role === "ADMIN" && (
                        <Button onClick={() => setCreateInstanceOpen(true)}>
                          <Plus className="h-4 w-4 mr-2" />
                          {t("page.addFirstInstance")}
                        </Button>
                      )}
                    </div>
                  </div>
                ) : filteredInstances.length === 0 ? (
                  <div className="flex items-center justify-center py-12">
                    <div className="text-center">
                      <Search className="h-16 w-16 mx-auto text-muted-foreground mb-4" />
                      <h3 className="text-lg text-foreground mb-2">
                        {t("page.noInstancesFound")}
                      </h3>
                      <p className="text-sm text-muted-foreground">
                        {t("page.noInstancesMatch")}
                      </p>
                    </div>
                  </div>
                ) : instanceViewMode === "table" ? (
                  <InstanceTableView
                    instances={filteredInstances}
                    isActiveInstance={(id) => activeSession?.instance_id === id}
                    userRole={selectedSite.role}
                    reachability={reachabilityFor}
                    onConnect={handleConnect}
                    onDisconnect={handleDisconnect}
                    onEdit={handleEditInstance}
                    onMove={handleMoveInstance}
                    onDelete={handleDeleteInstance}
                  />
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {filteredInstances.map((instance) => (
                      <InstanceCard
                        key={instance.id}
                        instance={instance}
                        isActive={activeSession?.instance_id === instance.id}
                        userRole={selectedSite.role}
                        reachability={reachabilityFor(instance.id)}
                        onConnect={handleConnect}
                        onDisconnect={handleDisconnect}
                        onEdit={handleEditInstance}
                        onMove={handleMoveInstance}
                        onDelete={handleDeleteInstance}
                      />
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : selectedSection === "user-management" ? (
            <div className="flex-1 overflow-auto p-6">
              <UserManagement />
            </div>
          ) : selectedSection === "authentication" ? (
            <div className="flex-1 overflow-auto p-6">
              <AuthenticationSettings />
            </div>
          ) : selectedSection === "api-tokens" ? (
            <div className="flex-1 overflow-auto p-6">
              <ApiTokensPanel />
            </div>
          ) : selectedSection === "organizations" ? (
            <div className="flex-1 overflow-auto p-6">
              <OrgManagement />
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center">
              <div className="text-center">
                <Building2 className="h-16 w-16 mx-auto text-muted-foreground mb-4" />
                <h3 className="text-lg text-foreground mb-2">
                  {t("page.selectSite")}
                </h3>
                <p className="text-sm text-muted-foreground">
                  {t("page.selectSiteDescription")}
                </p>
              </div>
            </div>
          )}
        </div>

      {/* Site Modals */}
      <SiteModal
        open={createSiteOpen || !!siteToEdit}
        onOpenChange={(open) => {
          if (!open) {
            setCreateSiteOpen(false);
            setSiteToEdit(null);
          }
        }}
        onSuccess={handleSiteSuccess}
        existing={siteToEdit}
      />
      <DeleteSiteModal
        open={deleteSiteOpen}
        onOpenChange={setDeleteSiteOpen}
        onSuccess={handleSiteSuccess}
        site={siteToDelete}
        instanceCount={instanceCount}
      />

      {/* Instance Modals */}
      {selectedSite && (
        <>
          <InstanceModal
            open={createInstanceOpen || editInstanceOpen}
            onOpenChange={(open) => {
              if (!open) {
                setCreateInstanceOpen(false);
                setEditInstanceOpen(false);
              }
            }}
            onSuccess={handleInstanceSuccess}
            existing={editInstanceOpen ? selectedInstance : null}
            site={selectedSite}
            sites={sites}
          />
          <MoveInstanceModal
            open={moveInstanceOpen}
            onOpenChange={setMoveInstanceOpen}
            onSuccess={handleInstanceSuccess}
            instance={selectedInstance}
            currentSite={selectedSite}
            allSites={sites}
          />
          <DeleteInstanceModal
            open={deleteInstanceOpen}
            onOpenChange={setDeleteInstanceOpen}
            onSuccess={handleInstanceSuccess}
            instance={selectedInstance}
            userRole={selectedSite.role}
          />
        </>
      )}

      {/* Full Backup & Restore Modal */}
      <BackupRestoreModal
        open={backupRestoreOpen}
        onOpenChange={setBackupRestoreOpen}
        onRestored={handleRestored}
      />

      <Toaster />
    </div>
  );
}
