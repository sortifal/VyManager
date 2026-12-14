"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { ChevronDown, LogOut, PowerOff, Bug } from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { useSession } from "@/lib/auth-client";
import { signOutFully } from "@/lib/logout";
import { useSessionStore } from "@/store/session-store";
import { usePermissions } from "@/hooks/usePermissions";
import { FeatureGroup } from "@/lib/api/user-management";
import { ThemeSelector } from "@/components/ui/theme-selector";
import { LanguageSelector } from "@/components/ui/language-selector";
import { SearchCommand } from "@/components/search/SearchCommand";
import { BugReportModal } from "@/components/bug-report/BugReportModal";

import { getHomeNavigation, getMoreNavigation, type NavItem, type NavChild } from "@/lib/navigation";
import { useNavTitle } from "@/i18n/nav-title";


export function Sidebar() {
  const t = useTranslations("sidebar");
  const navTitle = useNavTitle();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  // Home profile: the sidebar shows what one home router needs; the rest
  // of VyManager stays one click away under "More". Remembered per browser.
  const [showMore, setShowMore] = useState(false);
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read a per-browser preference after mount
      setShowMore(localStorage.getItem("nav-show-more") === "1");
    } catch {
      /* storage unavailable: start collapsed */
    }
  }, []);
  const toggleMore = () => {
    setShowMore((prev) => {
      try {
        localStorage.setItem("nav-show-more", prev ? "0" : "1");
      } catch {
        /* storage unavailable: keep the choice for this visit only */
      }
      return !prev;
    });
  };

  /** A link with a query (Wi-Fi, Port Forwards) is active only when the query matches too. */
  const isHrefActive = (href: string) => {
    const [path, query] = href.split("?");
    if (pathname !== path) return false;
    if (!query) return !searchParams.get("type");
    return [...new URLSearchParams(query)].every(([k, v]) => searchParams.get(k) === v);
  };
  const [openItems, setOpenItems] = useState<string[]>([]);
  const [bugReportOpen, setBugReportOpen] = useState(false);
  const { data: session } = useSession();
  const { activeSession, loadSession, disconnectFromInstance, appliance } = useSessionStore();
  const { canRead } = usePermissions();

  // Load active session on mount
  useEffect(() => {
    loadSession();
  }, [loadSession]);

  const handleLogout = async () => {
    await signOutFully(activeSession ? () => disconnectFromInstance() : undefined);
    router.push("/login");
  };

  // Initialize and update openItems based on current pathname
  useEffect(() => {
    const activeParents: string[] = [];
    const parents: [string, NavItem[]][] = [["", getHomeNavigation({ appliance })], ["more:", getMoreNavigation({ appliance })]];
    parents.forEach(([prefix, items]) => items.forEach((item) => {
      if (item.children?.some((child) => pathname === child.href.split("?")[0])) {
        activeParents.push(prefix + item.title);
      }
    }));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- open the active route's parent menus on navigation
    setOpenItems(activeParents);
  }, [pathname, appliance]);

  const toggleItem = (title: string) => {
    setOpenItems((prev) =>
      prev.includes(title)
        ? prev.filter((item) => item !== title)
        : [...prev, title]
    );
  };

  /**
   * Filter navigation items based on user permissions.
   * Only shows items if:
   * 1. No permission required, OR
   * 2. User has READ access to the required feature
   * 3. Special case: Unicast Protocols shows if user has any routing protocol permission
   */
  const filterNavigation = (items: NavItem[]): NavItem[] => {
    return items.map((item) => {
      // Filter children first
      if (item.children) {
        const visibleChildren = item.children.filter((child) => {
          // If no permission required, always show
          if (!child.requiredPermission) return true;

          // Special case for Unicast Protocols: show if user has UNICAST_PROTOCOLS
          // OR any individual routing protocol permission
          if (child.requiredPermission === FeatureGroup.UNICAST_PROTOCOLS) {
            return canRead(FeatureGroup.UNICAST_PROTOCOLS) ||
                   canRead(FeatureGroup.BGP) ||
                   canRead(FeatureGroup.OSPF) ||
                   canRead(FeatureGroup.OSPFV3) ||
                   canRead(FeatureGroup.ISIS) ||
                   canRead(FeatureGroup.OPENFABRIC) ||
                   canRead(FeatureGroup.RIP) ||
                   canRead(FeatureGroup.RIPNG) ||
                   canRead(FeatureGroup.BABEL);
          }

          // Special case for Static & Failover: show if user has STATIC_ROUTES OR FAILOVER
          if (child.requiredPermission === FeatureGroup.STATIC_ROUTES) {
            return canRead(FeatureGroup.STATIC_ROUTES) || canRead(FeatureGroup.FAILOVER);
          }

          // Special case for Routing Infrastructure: show if user has ROUTING_INFRASTRUCTURE
          // OR any individual infrastructure component permission
          if (child.requiredPermission === FeatureGroup.ROUTING_INFRASTRUCTURE) {
            return canRead(FeatureGroup.ROUTING_INFRASTRUCTURE) ||
                   canRead(FeatureGroup.BFD) ||
                   canRead(FeatureGroup.MPLS) ||
                   canRead(FeatureGroup.SEGMENT_ROUTING) ||
                   canRead(FeatureGroup.NHRP) ||
                   canRead(FeatureGroup.RPKI);
          }

          // Special case for Multicast: show if user has MULTICAST
          // OR any individual multicast protocol permission
          if (child.requiredPermission === FeatureGroup.MULTICAST) {
            return canRead(FeatureGroup.MULTICAST) ||
                   canRead(FeatureGroup.IGMP_PROXY) ||
                   canRead(FeatureGroup.PIM) ||
                   canRead(FeatureGroup.PIM6);
          }

          // Special cases for Firewall sub-features: show if user has FIREWALL OR the specific permission
          if (child.requiredPermission === FeatureGroup.FIREWALL_POLICIES) {
            return canRead(FeatureGroup.FIREWALL) || canRead(FeatureGroup.FIREWALL_POLICIES);
          }
          if (child.requiredPermission === FeatureGroup.FIREWALL_BRIDGE) {
            return canRead(FeatureGroup.FIREWALL) || canRead(FeatureGroup.FIREWALL_BRIDGE);
          }
          if (child.requiredPermission === FeatureGroup.FIREWALL_GROUPS) {
            return canRead(FeatureGroup.FIREWALL) || canRead(FeatureGroup.FIREWALL_GROUPS);
          }
          if (child.requiredPermission === FeatureGroup.FIREWALL_ZONES) {
            return canRead(FeatureGroup.FIREWALL) || canRead(FeatureGroup.FIREWALL_ZONES);
          }
          if (child.requiredPermission === FeatureGroup.FIREWALL_GLOBAL_OPTIONS) {
            return canRead(FeatureGroup.FIREWALL) || canRead(FeatureGroup.FIREWALL_GLOBAL_OPTIONS);
          }
          if (child.requiredPermission === FeatureGroup.FIREWALL_FLOWTABLES) {
            return canRead(FeatureGroup.FIREWALL) || canRead(FeatureGroup.FIREWALL_FLOWTABLES);
          }

          // Special cases for Routing Policies: show if user has ROUTING_POLICIES OR the specific permission
          if (child.requiredPermission === FeatureGroup.ACCESS_LIST) {
            return canRead(FeatureGroup.ROUTING_POLICIES) || canRead(FeatureGroup.ACCESS_LIST);
          }
          if (child.requiredPermission === FeatureGroup.PREFIX_LIST) {
            return canRead(FeatureGroup.ROUTING_POLICIES) || canRead(FeatureGroup.PREFIX_LIST);
          }
          if (child.requiredPermission === FeatureGroup.ROUTE_POLICY) {
            return canRead(FeatureGroup.ROUTING_POLICIES) || canRead(FeatureGroup.ROUTE_POLICY);
          }
          if (child.requiredPermission === FeatureGroup.ROUTE_MAP) {
            return canRead(FeatureGroup.ROUTING_POLICIES) || canRead(FeatureGroup.ROUTE_MAP);
          }
          if (child.requiredPermission === FeatureGroup.LOCAL_ROUTE) {
            return canRead(FeatureGroup.ROUTING_POLICIES) || canRead(FeatureGroup.LOCAL_ROUTE);
          }
          if (child.requiredPermission === FeatureGroup.BGP_AS_PATH) {
            return canRead(FeatureGroup.ROUTING_POLICIES) || canRead(FeatureGroup.BGP_AS_PATH);
          }
          if (child.requiredPermission === FeatureGroup.BGP_COMMUNITY) {
            return canRead(FeatureGroup.ROUTING_POLICIES) || canRead(FeatureGroup.BGP_COMMUNITY);
          }
          if (child.requiredPermission === FeatureGroup.BGP_EXTENDED_COMMUNITY) {
            return canRead(FeatureGroup.ROUTING_POLICIES) || canRead(FeatureGroup.BGP_EXTENDED_COMMUNITY);
          }
          if (child.requiredPermission === FeatureGroup.BGP_LARGE_COMMUNITY) {
            return canRead(FeatureGroup.ROUTING_POLICIES) || canRead(FeatureGroup.BGP_LARGE_COMMUNITY);
          }

          // If permission required, check if user has READ access
          return canRead(child.requiredPermission);
        });

        // If all children are filtered out, hide the parent
        if (visibleChildren.length === 0) {
          return null;
        }

        return { ...item, children: visibleChildren };
      }

      // For items without children, check permission requirement
      if (item.requiredPermission && !canRead(item.requiredPermission)) {
        return null;
      }

      return item;
    }).filter((item): item is NavItem => item !== null);
  };

  const homeItems = filterNavigation(getHomeNavigation({ appliance }));
  const moreItems = filterNavigation(getMoreNavigation({ appliance }));
  // An item under "More" that is open right now keeps the section visible.
  const moreHasActive = moreItems.some((item) =>
    (item.href && isHrefActive(item.href)) || item.children?.some((c) => isHrefActive(c.href))
  );
  const moreOpen = showMore || moreHasActive;

  const renderItems = (items: NavItem[], start: number, keyPrefix: string) =>
    items.map((item, i) => {
      const num = String(start + i).padStart(2, "0");
      const isActive = (item.href ? isHrefActive(item.href) : false) ||
        !!item.children?.some((child) => isHrefActive(child.href));
      const openKey = keyPrefix + item.title;

      if (item.children) {
        const isOpen = openItems.includes(openKey);
        return (
          <Collapsible
            key={openKey}
            open={isOpen}
            onOpenChange={() => toggleItem(openKey)}
          >
            <CollapsibleTrigger
              className={cn(
                "group flex w-full items-center gap-3 border border-transparent px-3 py-[9px] text-left text-sm transition-colors",
                isActive ? "text-foreground" : "text-fg-2 hover:text-foreground"
              )}
            >
              <span className={cn("ds-num", isActive && "text-fg-2")}>{num}</span>
              <span className="flex-1 truncate">{navTitle(item.title)}</span>
              <ChevronDown
                className={cn(
                  "h-3.5 w-3.5 text-fg-4 transition-transform group-hover:text-fg-2",
                  isOpen && "rotate-180"
                )}
              />
            </CollapsibleTrigger>
            <CollapsibleContent className="ml-[22px] mb-1 flex flex-col gap-0.5 border-l border-line pl-2">
              {item.children.map((child: NavChild) => {
                const isChildActive = isHrefActive(child.href);
                return (
                  <Link
                    key={`${child.href}-${child.title}`}
                    href={child.href}
                    className={cn(
                      "flex items-center border px-3 py-[7px] text-[13px] transition-colors",
                      isChildActive
                        ? "border-line-2 bg-bg-2 text-foreground"
                        : "border-transparent text-fg-2 hover:text-foreground"
                    )}
                  >
                    <span className="truncate">{navTitle(child.title)}</span>
                  </Link>
                );
              })}
            </CollapsibleContent>
          </Collapsible>
        );
      }

      return (
        <Link
          key={openKey}
          href={item.href!}
          className={cn(
            "flex items-center gap-3 border px-3 py-[9px] text-sm transition-colors",
            isActive
              ? "border-line-2 bg-bg-2 text-foreground"
              : "border-transparent text-fg-2 hover:text-foreground"
          )}
        >
          <span className={cn("ds-num", isActive && "text-fg-2")}>{num}</span>
          <span className="truncate">{navTitle(item.title)}</span>
        </Link>
      );
    });

  return (
    <div className="flex h-screen w-[232px] shrink-0 flex-col border-r border-line bg-background">
      {/* Brand: wordmark + kicker, no logo */}
      <div className="shrink-0 border-b border-line px-[22px] pt-[22px] pb-[22px]">
        <div className="ds-wordmark text-foreground">VyManager</div>
        <div className="ds-kicker mt-2">{t("subtitle")}</div>
      </div>

      {/* Search */}
      <div className="px-2.5 pt-[14px] shrink-0">
        <SearchCommand />
      </div>

      {/* Navigation: numbered, square, hairline-bordered active item */}
      <ScrollArea className="flex-1 min-h-0 px-2.5 py-[14px]">
        <nav className="flex flex-col gap-0.5">
          {renderItems(homeItems, 1, "")}

          {moreItems.length > 0 && (
            <>
              <button
                type="button"
                onClick={toggleMore}
                aria-expanded={moreOpen}
                className="mt-[14px] flex w-full items-center gap-3 border-t border-line px-3 pt-[14px] pb-[9px] text-left"
              >
                <span className="ds-label flex-1">{moreOpen ? t("fewerFeatures") : t("moreFeatures")}</span>
                <ChevronDown className={cn("h-3.5 w-3.5 text-fg-4 transition-transform", moreOpen && "rotate-180")} />
              </button>
              {moreOpen && renderItems(moreItems, homeItems.length + 1, "more:")}
            </>
          )}
        </nav>
      </ScrollArea>

      {/* Footer: instance status, preferences, user */}
      <div className="shrink-0 border-t border-line">
        {/* Active instance: a status dot always paired with words */}
        {activeSession ? (
          <div className="flex items-center gap-2.5 border-b border-line px-[22px] py-[14px]">
            <span className="h-[7px] w-[7px] shrink-0 rounded-full bg-ok" title={t("connected")} />
            <div className="min-w-0 flex-1">
              <p className="truncate font-mono text-xs text-foreground">{activeSession.instance_name}</p>
              <p className="truncate font-mono text-[11px] text-fg-3">{activeSession.site_name}</p>
            </div>
            {!appliance && (
              <Button
                onClick={async () => {
                  await disconnectFromInstance();
                  router.push("/sites");
                }}
                variant="ghost"
                size="icon-sm"
                className="shrink-0"
                title={t("disconnectInstance")}
              >
                <PowerOff className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>
        ) : appliance ? null : (
          <div className="border-b border-line px-[22px] py-[14px]">
            <Button
              onClick={() => router.push("/sites")}
              variant="default"
              className="w-full justify-center"
            >
              {t("connectToInstance")}
            </Button>
          </div>
        )}

        <div className="flex flex-col gap-1.5 px-2.5 py-2.5">
          <ThemeSelector />
          <LanguageSelector />
          <Button
            onClick={() => setBugReportOpen(true)}
            variant="ghost"
            size="sm"
            className="w-full justify-start gap-2 font-mono text-[11px] uppercase tracking-[0.1em]"
          >
            <Bug className="h-3.5 w-3.5" />
            {t("reportBug")}
          </Button>
          <BugReportModal open={bugReportOpen} onOpenChange={setBugReportOpen} />
        </div>

        {/* User + log out */}
        <div className="flex items-center gap-2 border-t border-line px-[22px] py-2.5">
          <span className="min-w-0 flex-1 truncate font-mono text-xs text-fg-2">
            {session?.user?.name || session?.user?.email || t("userFallback")}
          </span>
          <Button
            onClick={handleLogout}
            variant="ghost"
            size="sm"
            className="shrink-0 font-mono text-xs"
            title={t("logout")}
          >
            <LogOut className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </div>
  );
}
