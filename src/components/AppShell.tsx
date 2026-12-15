import { profileOrganizationId } from "../lib/presence/vault";
import { useState, useEffect, useRef } from "react";
import { useMediaQuery } from "../lib/useMediaQuery";
import { trackUiEvent } from "../services/uiEvents";
import {
  ChevronLeft,
  ChevronRight,
  LogOut,
  MapPin,
  ChevronDown,
  Shield,
  Wifi,
  Target,
  Bot,
  Factory,
  Wrench,
  ChartBar as BarChart3,
  TriangleAlert as AlertTriangle,
  Cpu,
  Plug,
  Settings,
  BookOpen,
  TrendingUp,
  FlaskConical,
  Layers,
  SquareCheck as CheckSquare,
  Users,
  Bell,
  Command,
  Menu,
  Home,
  Boxes,
  Map as MapIcon,
  MoreHorizontal,
} from "lucide-react";
import { platformService, UserContext } from "../services/platform";
import { supabase } from "../lib/supabase";
import {
  getNotifications,
  markNotificationRead,
  type NotificationRow,
} from "../services/operatingLoopService";
import { motion, AnimatePresence } from "framer-motion";
import { BrandWordmark } from "./BrandWordmark";
import { CommandSearch } from "./CommandSearch";
import { CopilotDock } from "./CopilotDock";
import { useAuth } from "./AuthProvider";
import { isNavItemVisible } from "../lib/roleNavigation";
import { OperatingSiteScopeContext } from "./sync-context/OperatingSiteScope";

interface AppShellProps {
  children: React.ReactNode;
  currentPath: string;
  onNavigate: (path: string) => void;
}

interface Site {
  id: string;
  name: string;
  code: string;
}

interface NavGroup {
  id: string;
  label: string;
  icon: React.ElementType;
  items: NavItem[];
}

interface NavItem {
  id: string;
  label: string;
  path: string;
  badge?: number;
  accent?: string;
}

const AUTONOMY_MODE = "Human-in-the-Loop";
const AUTONOMY_COLOR = "text-amber-400";

// The tree follows the corrected spine (docs/enterprise-readiness/
// navigation-lifecycle-ia.md §2): what we own → what work should exist → the
// standing programme strategy justifies → the whole-life frame → this week's
// work → performance. 49 items in 9 groups (6/4/5/2/4/11/8/4/5) — the counts
// roleNavigation.test.ts snapshots. Reliability Strategy sits directly above
// Maintenance Programme so the parent edge — strategy → programme — reads
// adjacently in the sidebar.
const navGroups: NavGroup[] = [
  {
    id: "mission",
    label: "Mission",
    icon: Target,
    items: [
      {
        id: "mission-control",
        label: "Mission Control",
        path: "/mission-control",
        accent: "teal",
      },
      {
        id: "command-centers",
        label: "Command Centers",
        path: "/command-centers",
      },
      { id: "readiness", label: "Readiness", path: "/readiness" },
      { id: "sync-context", label: "Sync Context", path: "/context" },
      { id: "assessments", label: "Assessments", path: "/assessments" },
      {
        id: "cowork",
        label: "Decision Workspace",
        path: "/decision-cases",
      },
    ],
  },
  {
    id: "asset-foundation",
    label: "Asset Foundation",
    icon: Factory,
    items: [
      { id: "assets", label: "Asset Register", path: "/assets" },
      {
        id: "asset-ontology",
        label: "Class Profiles & Ontology",
        path: "/assets/ontology",
      },
      {
        id: "asset-twins",
        label: "Twin & Naming Coverage",
        path: "/assets/twins",
      },
      { id: "onboarding", label: "Asset Onboarding", path: "/onboarding" },
    ],
  },
  {
    // L3 — what work should exist. Risk & Consequence precedes Interval
    // Decisions because consequence evaluation (JA1011 cl. 5.5) precedes
    // policy and interval selection (cl. 5.6–5.7).
    id: "reliability-strategy",
    label: "Reliability Strategy",
    icon: FlaskConical,
    items: [
      {
        id: "reliability",
        label: "Failure Modes & Strategy",
        path: "/reliability",
      },
      { id: "risk", label: "Risk Operating System", path: "/risk" },
      {
        id: "intervals",
        label: "Interval Decisions",
        path: "/reliability/intervals",
      },
      { id: "knowledge", label: "Knowledge Base", path: "/knowledge" },
      {
        id: "engineering-models",
        label: "Engineering Models",
        path: "/engineering-models",
      },
    ],
  },
  {
    id: "maintenance-programme",
    label: "Maintenance Programme",
    icon: BookOpen,
    items: [
      {
        id: "job-plans",
        label: "Job Plans & Task Library",
        path: "/job-plans",
      },
      { id: "pm-programme", label: "PM Programme", path: "/pm-programme" },
    ],
  },
  {
    // Whole life (L2). Reliability by Design earned its item back when the
    // RAM allocation stopped being pinned to the demo project code: it now
    // lists the org's own capital projects and states plainly when there are
    // none, so the P-7 disqualifier (permanently empty for real tenants) no
    // longer applies. Read-only for every role — all seven of its tables are
    // SELECT-only RLS.
    id: "whole-life",
    label: "Whole Life",
    icon: Layers,
    items: [
      { id: "develop", label: "Sync Develop", path: "/develop" },
      { id: "lifecycle", label: "Lifecycle Position", path: "/lifecycle" },
      {
        id: "lifecycle-decisions",
        label: "Repair / Replace / Retire",
        path: "/lifecycle/decisions",
      },
      { id: "design", label: "Reliability by Design", path: "/design" },
    ],
  },
  {
    // L4 — this week's work, correctly positioned as the innermost loop.
    // Sync Recovery coordinates live events across work, schedule and handover.
    // Shutdowns & Turnarounds is now discoverable because C9.05 gives it a
    // governed human planning-window write and persisted optimization runs.
    id: "work",
    label: "Work Management",
    icon: Wrench,
    items: [
      { id: "notifications", label: "Notifications", path: "/notifications" },
      { id: "field", label: "Field", path: "/field" },
      { id: "work", label: "Work Action Board", path: "/work" },
      {
        id: "scheduling",
        label: "Weekly Schedule & Crew",
        path: "/scheduling",
      },
      { id: "recovery", label: "Sync Recovery", path: "/recovery" },
      {
        id: "turnarounds",
        label: "Shutdowns & Turnarounds",
        path: "/turnarounds",
      },
      { id: "materials", label: "Materials & Spares", path: "/materials" },
      {
        id: "handover",
        label: "Release & Return to Service",
        path: "/handover",
      },
      { id: "briefing", label: "Operational Briefing", path: "/briefing" },
      { id: "playbooks", label: "Playbooks", path: "/playbooks" },
      { id: "emergency", label: "Emergency Mode", path: "/emergency" },
    ],
  },
  {
    // Decision Governance moved here from AI Workforce: it holds
    // decision_rights, the ISO 55001 cl. 4.5 decision-making framework —
    // governance of the operation, not an AI feature.
    id: "performance",
    label: "Performance & Governance",
    icon: BarChart3,
    items: [
      {
        id: "executive",
        label: "Executive Intelligence",
        path: "/executive",
      },
      { id: "oee", label: "OEE Dashboard", path: "/oee" },
      { id: "value", label: "Value Realization", path: "/value" },
      { id: "benchmarking", label: "Benchmarking", path: "/benchmarking" },
      {
        id: "organizational-maturity",
        label: "Maturity Assessment",
        path: "/organizational-maturity",
      },
      { id: "learning-loop", label: "Learning Loop", path: "/learning-loop" },
      {
        id: "decision-governance",
        label: "Decision Governance",
        path: "/governance",
      },
      { id: "trust", label: "Trust & Explainability", path: "/trust" },
    ],
  },
  {
    id: "ai",
    label: "AI Workforce",
    icon: Bot,
    items: [
      { id: "ai-workforce", label: "AI Agents", path: "/ai-workforce" },
      {
        id: "autonomy-maturity",
        label: "Autonomy Maturity",
        path: "/autonomy-maturity",
      },
      { id: "approvals", label: "Approvals", path: "/approvals" },
      { id: "guard", label: "SyncAI Guard", path: "/guard" },
    ],
  },
  {
    // Setup Wizard and Artifacts are removed, not hidden: /setup is shadowed
    // by the unauthenticated route, and the artifacts page hardcodes its
    // contents (spec §2 Removals).
    id: "system",
    label: "System",
    icon: Settings,
    items: [
      { id: "integrations", label: "Integrations", path: "/integrations" },
      {
        id: "integration-health",
        label: "Integration Health",
        path: "/integration-health",
      },
      { id: "settings", label: "Settings", path: "/settings" },
      {
        id: "security-log",
        label: "Security Audit Log",
        path: "/security-log",
      },
      {
        id: "pilot-leads",
        label: "Pilot Leads",
        path: "/pilot-leads",
      },
    ],
  },
];

export function AppShell({ children, currentPath, onNavigate }: AppShellProps) {
  const { user, profile } = useAuth();
  const [welcomeHost, setWelcomeHost] = useState<HTMLDivElement | null>(null);
  const profileOrg =
    profile &&
    "organization_id" in profile &&
    typeof profile.organization_id === "string"
      ? profile.organization_id
      : null;
  const currentActor = useRef<string | undefined>(user?.id);
  currentActor.current = user?.id;
  const currentTenant = useRef<string | null>(profileOrg);
  currentTenant.current = profileOrg;
  const identity = `${user?.id ?? ""}:${profile?.id ?? ""}:${profileOrg ?? ""}`;
  const identityEpoch = useRef({ identity, generation: 0 });
  if (identityEpoch.current.identity !== identity)
    identityEpoch.current = {
      identity,
      generation: identityEpoch.current.generation + 1,
    };
  const appRole = (profile?.role as string) ?? null;
  // Role-shaped command center: each level sees its own working surface.
  const visibleGroups = navGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => isNavItemVisible(appRole, item.id)),
    }))
    .filter((group) => group.items.length > 0);
  const [userContext, setUserContext] = useState<UserContext | null>(null);
  const scopeCurrent =
    !!userContext &&
    userContext.user_id === user?.id &&
    profile?.id === user.id &&
    profileOrg === userContext.organization_id;
  const [signOutState, setSignOutState] = useState<"idle" | "pending" | "failed">("idle");
  const [isCollapsed, setIsCollapsed] = useState(false);
  const isMobile = !useMediaQuery("(min-width: 768px)");
  const [drawerOpen, setDrawerOpen] = useState(false);
  useEffect(() => {
    setDrawerOpen(false);
    trackUiEvent("page_view");
  }, [currentPath]);

  const [sites, setSites] = useState<Site[]>([]);
  const [selectedSiteId, setSelectedSiteId] = useState<string | null>(null);
  const [sitePickerOpen, setSitePickerOpen] = useState(false);
  const [badges, setBadges] = useState({ work: 0, approvals: 0 });
  const [commandSearchOpen, setCommandSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifs, setNotifs] = useState<NotificationRow[]>([]);
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(
    new Set(navGroups.map((group) => group.id)),
  );
  // These are deliberately evidence-neutral until a tenant-health aggregator
  // supplies a live, reviewable status. Never imply healthy controls by default.
  const [systemHealth] = useState({
    intelligence: "not evaluated",
    integration: "not evaluated",
    governance: "not evaluated",
  });

  useEffect(() => {
    let current = true;
    setUserContext(null);
    setSites([]);
    setSelectedSiteId(null);
    setBadges({ work: 0, approvals: 0 });
    setNotifs([]);
    setNotifOpen(false);
    setSitePickerOpen(false);
    if (user?.id)
      void platformService
        .getCurrentUserContext()
        .then((context) => {
          if (
            !current ||
            context?.user_id !== user.id ||
            currentActor.current !== user.id
          )
            return;
          setUserContext(context);
          setSelectedSiteId(context.default_site_id ?? null);
        })
        .catch(() => {
          if (current) setUserContext(null);
        });
    return () => {
      current = false;
    };
  }, [user?.id, profileOrg]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setCommandSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  useEffect(() => {
    if (!drawerOpen) return;
    const onEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrawerOpen(false);
    };
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [drawerOpen]);

  useEffect(() => {
    if (userContext) {
      loadSites();
      loadBadges();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userContext]);

  const loadSites = async () => {
    if (!userContext) return;
    const generation = identityEpoch.current.generation;
    const { data } = await supabase
      .from("sites")
      .select("id, name, code")
      .eq("organization_id", userContext.organization_id)
      .order("name");
    if (
      data &&
      currentActor.current === userContext.user_id &&
      currentTenant.current === userContext.organization_id &&
      generation === identityEpoch.current.generation
    )
      setSites(data);
  };

  const loadBadges = async () => {
    if (!userContext) return;
    const generation = identityEpoch.current.generation;
    const [woRes, approvalRes] = await Promise.all([
      supabase
        .from("work_orders")
        .select("id", { count: "exact", head: true })
        .in("status", ["pending", "in_progress"]),
      supabase
        .from("approvals")
        .select("id", { count: "exact", head: true })
        .eq("status", "pending"),
    ]);
    if (
      currentActor.current === userContext.user_id &&
      currentTenant.current === userContext.organization_id &&
      generation === identityEpoch.current.generation
    )
      setBadges({ work: woRes.count || 0, approvals: approvalRes.count || 0 });
  };

  const handleSiteChange = async (siteId: string | null) => {
    if (!scopeCurrent || !userContext) return;
    const generation = identityEpoch.current.generation;
    const actorId = userContext.user_id;
    setSelectedSiteId(siteId);
    setSitePickerOpen(false);
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (
      user?.id === actorId &&
      generation === identityEpoch.current.generation &&
      currentTenant.current === userContext.organization_id
    ) {
      await supabase
        .from("user_profiles")
        .update({ default_site_id: siteId })
        .eq("id", user.id);
    }
  };

  const handleSignOut = async () => {
    setSignOutState("pending");
    try {
      await platformService.signOut();
    } catch {
      setSignOutState("failed");
    }
  };

  const toggleGroup = (id: string) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Nested routes (/reliability/intervals under /reliability) mean a bare
  // prefix match would light two items at once; the longest matching path is
  // the one the user is actually on.
  const matchesPath = (path: string) =>
    currentPath === path ||
    (path !== "/" &&
      path !== "/mission-control" &&
      currentPath.startsWith(path));
  const activeNavPath = navGroups
    .flatMap((group) => group.items)
    .filter((item) => matchesPath(item.path))
    .sort((a, b) => b.path.length - a.path.length)[0]?.path;
  const isActive = (path: string) => path === activeNavPath;

  const visibleSites = scopeCurrent ? sites : [];
  const selectedSite = visibleSites.find((s) => s.id === selectedSiteId);

  const getBadge = (item: NavItem) => {
    if (!scopeCurrent) return undefined;
    if (item.id === "work") return badges.work || undefined;
    if (item.id === "approvals") return badges.approvals || undefined;
    return item.badge;
  };

  const getPageTitle = () => {
    // Longest match, for the same reason as isActive above.
    const found = navGroups
      .flatMap((group) => group.items)
      .filter(
        (item) =>
          currentPath === item.path ||
          (item.path !== "/" && currentPath.startsWith(item.path)),
      )
      .sort((a, b) => b.path.length - a.path.length)[0];
    return found ? found.label : "Mission Control";
  };

  return (
    <div className="flex h-screen bg-overlook-void overflow-hidden">
      {/* Sidebar */}
      {/* Mobile drawer backdrop */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 md:hidden"
          onClick={() => setDrawerOpen(false)}
          aria-hidden="true"
        />
      )}

      <motion.aside
        animate={{ width: isMobile ? 240 : isCollapsed ? 64 : 240 }}
        transition={{ duration: 0.2, ease: "easeInOut" }}
        className={`fixed md:relative inset-y-0 left-0 z-50 h-full bg-overlook-void border-r border-white/5 shrink-0 overflow-hidden flex flex-col transition-transform duration-200 md:transition-none ${
          drawerOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"
        }`}
      >
        {/* Logo */}
        <div className="h-14 px-3 flex flex-col justify-center border-b border-white/5 shrink-0 overflow-hidden">
          <BrandWordmark />
          {!isCollapsed && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="mt-2 text-[10px] font-medium uppercase tracking-widest text-slate-400 leading-none"
            >
              Reliability Engineer
            </motion.div>
          )}
        </div>

        {/* Autonomy Mode Indicator */}
        {!isCollapsed && (
          <div className="px-3 py-2 border-b border-white/5">
            <div className="flex items-center gap-2 px-2 py-1.5 rounded-md bg-amber-500/10 border border-amber-500/20">
              <div className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
              <span className="text-xs font-semibold text-amber-400 tracking-wide uppercase">
                {AUTONOMY_MODE}
              </span>
            </div>
          </div>
        )}

        {/* Org + Site */}
        {!isCollapsed && userContext && (
          <div className="px-3 py-2.5 border-b border-white/5">
            <div className="text-xs text-slate-400 uppercase tracking-wider mb-1">
              Organization
            </div>
            <div className="text-xs font-semibold text-slate-200 truncate">
              {userContext.organization_name}
            </div>
            {userContext.roles && userContext.roles.length > 0 && (
              <div className="text-xs text-signal-cyan mt-0.5">
                {userContext.roles[0].name}
              </div>
            )}
            {visibleSites.length > 0 && (
              <div className="relative mt-2">
                <button
                  onClick={() => setSitePickerOpen(!sitePickerOpen)}
                  className="w-full flex items-center gap-1.5 px-2 py-1.5 bg-white/3 border border-white/6 rounded-md text-xs text-slate-400 hover:bg-white/6 transition-colors"
                >
                  <MapPin className="w-3 h-3 shrink-0" />
                  <span className="flex-1 text-left truncate">
                    {selectedSite?.name || "All Sites"}
                  </span>
                  <ChevronDown
                    className={`w-3 h-3 transition-transform ${sitePickerOpen ? "rotate-180" : ""}`}
                  />
                </button>
                {sitePickerOpen && (
                  <div className="absolute top-full left-0 right-0 mt-1 bg-overlook-deep border border-white/8 rounded-lg shadow-2xl z-50 max-h-48 overflow-y-auto">
                    <button
                      onClick={() => handleSiteChange(null)}
                      className={`w-full text-left px-3 py-2 text-xs hover:bg-white/5 ${!selectedSiteId ? "text-signal-cyan" : "text-slate-300"}`}
                    >
                      All Sites
                    </button>
                    {visibleSites.map((site) => (
                      <button
                        key={site.id}
                        onClick={() => handleSiteChange(site.id)}
                        className={`w-full text-left px-3 py-2 text-xs hover:bg-white/5 ${selectedSiteId === site.id ? "text-signal-cyan" : "text-slate-300"}`}
                      >
                        {site.name}{" "}
                        <span className="text-slate-400">({site.code})</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto overflow-x-hidden py-2">
          {visibleGroups.map((group) => {
            const GroupIcon = group.icon;
            const isGroupExpanded = expandedGroups.has(group.id);
            return (
              <div key={group.id} className="mb-1">
                <button
                  onClick={() => toggleGroup(group.id)}
                  className={`w-full flex items-center px-4 py-2 transition-colors ${
                    isCollapsed ? "justify-center" : "gap-2"
                  } text-overlook-haze hover:text-overlook-mist`}
                >
                  <GroupIcon className="w-3.5 h-3.5 shrink-0" />
                  {!isCollapsed && (
                    <>
                      <span className="flex-1 text-left text-[11px] font-semibold uppercase tracking-[0.18em]">
                        {group.label}
                      </span>
                      <ChevronDown
                        className={`w-3 h-3 transition-transform ${isGroupExpanded ? "" : "-rotate-90"}`}
                      />
                    </>
                  )}
                </button>

                <AnimatePresence>
                  {(isGroupExpanded || isCollapsed) && (
                    <motion.div
                      initial={isCollapsed ? false : { height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.15 }}
                      className="overflow-hidden"
                    >
                      {group.items.map((item) => {
                        const active = isActive(item.path);
                        const badge = getBadge(item);
                        return (
                          <button
                            key={item.id}
                            onClick={() => onNavigate(item.path)}
                            title={isCollapsed ? item.label : undefined}
                            className={`w-full flex items-center gap-3 transition-all relative group ${
                              isCollapsed
                                ? "justify-center px-2 py-2.5"
                                : "px-4 py-2"
                            } ${
                              active
                                ? "text-signal-cyan bg-signal-cyan/10"
                                : "text-overlook-mist/75 hover:text-overlook-paper hover:bg-white/3"
                            }`}
                          >
                            {active && (
                              <div className="absolute left-0 top-1/2 -translate-y-1/2 w-0.5 h-5 bg-signal-cyan rounded-r" />
                            )}
                            {!isCollapsed && (
                              <span className="text-sm font-medium">
                                {item.label}
                              </span>
                            )}
                            {!isCollapsed && badge ? (
                              <span className="ml-auto text-xs font-bold bg-red-500/20 text-red-400 border border-red-500/30 px-1.5 py-0.5 rounded-full">
                                {badge}
                              </span>
                            ) : null}
                            {isCollapsed && (
                              <div className="absolute left-full ml-2 px-2 py-1 bg-overlook-hull border border-white/8 text-white text-xs rounded-md whitespace-nowrap opacity-0 group-hover:opacity-100 pointer-events-none z-50 transition-opacity shadow-xl">
                                {item.label}
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </nav>

        {/* Footer */}
        <div className="border-t border-white/5 p-2">
          <button
            onClick={handleSignOut}
            disabled={signOutState === "pending"}
            aria-busy={signOutState === "pending"}
            aria-label="Sign out"
            className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-slate-400 hover:text-red-400 hover:bg-red-500/10 transition-colors focus:outline-hidden focus-visible:ring-2 focus-visible:ring-teal-300 ${
              isCollapsed ? "justify-center" : ""
            }`}
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!isCollapsed && <span className="text-sm">{signOutState === "pending" ? "Signing out…" : "Sign Out"}</span>}
          </button>
          {signOutState === "failed" && (
            <p role="alert" className="mt-2 text-sm text-red-300">Sign-out failed. Try again.</p>
          )}
          {!isCollapsed && (
            <div className="mt-2 px-2 py-1">
              <BrandWordmark className="h-5" />
              <div className="mt-1 text-[10px] text-slate-500">
                Platform v3.0 · build {__BUILD_SHA__}
              </div>
            </div>
          )}
        </div>
      </motion.aside>

      {/* Main */}
      <div className="flex-1 flex flex-col overflow-hidden min-w-0">
        {/* Top Bar */}
        <header className="h-14 bg-overlook-void/80 backdrop-blur-md border-b border-white/5 px-4 flex items-center justify-between shrink-0 z-10">
          <div className="flex items-center gap-4 min-w-0 flex-1">
            <button
              onClick={() => {
                trackUiEvent("drawer_open");
                setDrawerOpen(true);
              }}
              aria-label="Open navigation"
              aria-expanded={drawerOpen}
              className="md:hidden p-2 rounded-md text-slate-300 hover:text-signal-cyan hover:bg-signal-cyan/10 transition-colors focus:outline-hidden focus-visible:ring-2 focus-visible:ring-teal-300"
            >
              <Menu className="w-5 h-5" />
            </button>
            <button
              onClick={() => setIsCollapsed(!isCollapsed)}
              aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              aria-expanded={!isCollapsed}
              className="hidden md:inline-flex p-1.5 rounded-md text-slate-400 hover:text-signal-cyan hover:bg-signal-cyan/10 transition-colors focus:outline-hidden focus-visible:ring-2 focus-visible:ring-teal-300"
            >
              {isCollapsed ? (
                <ChevronRight className="w-4 h-4" />
              ) : (
                <ChevronLeft className="w-4 h-4" />
              )}
            </button>
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-sm font-semibold text-slate-200 truncate">
                {getPageTitle()}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {/* System status is evidence-neutral until live status evidence is loaded. */}
            <div
              className="hidden md:flex items-center gap-2 text-xs"
              title="Live tenant-health evidence has not been evaluated in this header."
            >
              <div className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-white/3 border border-white/5">
                <div className="w-1.5 h-1.5 rounded-full bg-slate-500" />
                <span className="text-slate-400">Intelligence</span>
                <span className="text-slate-500 font-medium capitalize">
                  {systemHealth.intelligence}
                </span>
              </div>
              <div className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-white/3 border border-white/5">
                <div className="w-1.5 h-1.5 rounded-full bg-slate-500" />
                <span className="text-slate-400">Integration</span>
                <span className="text-slate-500 font-medium capitalize">
                  {systemHealth.integration}
                </span>
              </div>
              <div className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-white/3 border border-white/5">
                <Shield className="w-3 h-3 text-slate-500" />
                <span className="text-slate-400">Governance</span>
                <span className="text-slate-500 font-medium capitalize">
                  {systemHealth.governance}
                </span>
              </div>
            </div>

            <div className="hidden sm:block w-px h-5 bg-white/6" />

            {/* Autonomy Badge */}
            <div
              className={`flex items-center gap-1.5 text-xs font-semibold ${AUTONOMY_COLOR}`}
            >
              <Cpu className="w-3.5 h-3.5" />
              <span className="hidden sm:block">{AUTONOMY_MODE}</span>
            </div>

            <div className="hidden sm:block w-px h-5 bg-white/6" />

            {/* Alerts */}
            <div className="relative">
              <button
                aria-label="Notifications"
                onClick={async () => {
                  if (!scopeCurrent) return;
                  const generation = identityEpoch.current.generation;
                  const next = !notifOpen;
                  setNotifOpen(next);
                  if (next) {
                    try {
                      const notifications = await getNotifications();
                      if (generation === identityEpoch.current.generation)
                        setNotifs(notifications);
                    } catch {
                      if (generation === identityEpoch.current.generation)
                        setNotifs([]);
                    }
                  }
                }}
                className="relative p-1.5 text-slate-400 hover:text-slate-200 transition-colors"
              >
                <Bell className="w-4 h-4" />
                {scopeCurrent &&
                  (badges.approvals > 0 || notifs.some((n) => !n.read)) && (
                    <span className="absolute top-0.5 right-0.5 w-2 h-2 bg-red-500 rounded-full" />
                  )}
              </button>
              {notifOpen && scopeCurrent && (
                <div className="absolute right-0 top-9 z-50 w-80 bg-overlook-deep border border-white/10 rounded-xl shadow-xl shadow-black/40 p-2">
                  <div className="px-2 py-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Notifications
                  </div>
                  {notifs.length === 0 && (
                    <div className="px-2 py-3 text-xs text-slate-400">
                      No notifications.
                    </div>
                  )}
                  {notifs.map((n) => (
                    <button
                      key={n.id}
                      onClick={async () => {
                        await markNotificationRead(n.id);
                        setNotifs((cur) =>
                          cur.map((x) =>
                            x.id === n.id ? { ...x, read: true } : x,
                          ),
                        );
                      }}
                      className={`w-full text-left px-2 py-2 rounded-lg hover:bg-white/4 ${n.read ? "opacity-60" : ""}`}
                    >
                      <div className="text-xs font-medium text-slate-200">
                        {n.title}
                      </div>
                      <div className="text-xs text-slate-400 mt-0.5">
                        {n.message}
                      </div>
                      <div className="text-xs text-slate-400 mt-0.5">
                        {new Date(n.created_at).toLocaleString()}
                        {!n.read && " · click to mark read"}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Command */}
            <button
              onClick={() => setCommandSearchOpen(true)}
              className="p-1.5 text-slate-400 hover:text-teal-400 transition-colors"
              title="Command Search (Cmd+K)"
            >
              <Command className="w-4 h-4" />
            </button>

            {/* User */}
            <div className="w-7 h-7 rounded-full bg-linear-to-br from-teal-500 to-cyan-400 flex items-center justify-center text-xs font-bold text-white shrink-0">
              {(scopeCurrent && userContext?.organization_name?.[0]) || "U"}
            </div>
          </div>
        </header>

        <div id="sync-assistant-welcome" ref={setWelcomeHost} />

        {/* Page Content */}
        <main
          className="flex-1 overflow-auto bg-overlook-void min-w-0 pb-20 md:pb-0"
          data-sync-page-content
        >
          <OperatingSiteScopeContext.Provider
            value={
              userContext &&
              userContext.user_id === user?.id &&
              profile?.id === user.id &&
              profileOrg === userContext.organization_id
                ? {
                    actorId: user.id,
                    organizationId: userContext.organization_id,
                    siteId: selectedSiteId,
                    siteName:
                      selectedSite?.name ??
                      (selectedSiteId ? "Selected site" : "All sites"),
                  }
                : null
            }
          >
            {children}
          </OperatingSiteScopeContext.Provider>
        </main>
      </div>

      {/* Mobile bottom tab bar — thumb-reach navigation (hidden on desktop). */}
      <nav
        aria-label="Primary mobile navigation"
        className="fixed bottom-0 inset-x-0 z-40 md:hidden bg-overlook-void/95 backdrop-blur-md border-t border-white/5 pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-5">
          {[
            {
              id: "mission",
              label: "Mission",
              path: "/mission-control",
              icon: Home,
            },
            { id: "assets", label: "Assets", path: "/assets", icon: Boxes },
            {
              id: "work",
              label: "Work",
              path: "/work",
              icon: Wrench,
              badge: badges.work,
            },
            { id: "field", label: "Field", path: "/field", icon: MapIcon },
          ].map((tab) => {
            const active =
              currentPath === tab.path ||
              (tab.path !== "/" && currentPath.startsWith(tab.path));
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                onClick={() => {
                  trackUiEvent("tab_tap", tab.label);
                  onNavigate(tab.path);
                }}
                aria-label={tab.label}
                aria-current={active ? "page" : undefined}
                className={`relative flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium transition-colors ${
                  active
                    ? "text-signal-cyan"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Icon className="w-5 h-5" />
                {tab.label}
                {!!tab.badge && tab.badge > 0 && (
                  <span className="absolute top-1.5 right-1/2 translate-x-4 min-w-4 h-4 px-1 rounded-full bg-signal-cyan text-[10px] font-bold text-white flex items-center justify-center">
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
          <button
            onClick={() => setDrawerOpen(true)}
            aria-label="More navigation"
            className={`flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium transition-colors ${
              drawerOpen
                ? "text-signal-cyan"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <MoreHorizontal className="w-5 h-5" />
            More
          </button>
        </div>
      </nav>

      {/* Command Search */}
      <CopilotDock
        key={`${user?.id ?? "signed-out"}:${(profile?.id === user?.id ? profileOrganizationId(profile) : "") ?? ""}`}
        currentPath={currentPath}
        onNavigate={onNavigate}
        welcomeHost={welcomeHost}
      />
      <CommandSearch
        open={commandSearchOpen}
        role={appRole}
        onClose={() => setCommandSearchOpen(false)}
        onNavigate={onNavigate}
      />
    </div>
  );
}

// Suppress unused import warnings — kept for potential future use
void Wifi;
void AlertTriangle;
void TrendingUp;
void CheckSquare;
void Users;
void Plug;
