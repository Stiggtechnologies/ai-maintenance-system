import { useCallback, useEffect, useRef, useState } from "react";
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  useNavigate,
  useLocation,
} from "react-router-dom";
import { supabase } from "./lib/supabase";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { Login } from "./pages/Login";
import { Signup } from "./pages/Signup";
import { EnterpriseAccess } from "./pages/EnterpriseAccess";
import { MarketplaceSignup } from "./pages/MarketplaceSignup";
import { AzureADCallback } from "./pages/AzureADCallback";
import { AuthConfirm } from "./pages/AuthConfirm";
import { AwsMarketplaceSignup } from "./pages/AwsMarketplaceSignup";
import { SalesforceSignup } from "./pages/SalesforceSignup";
import { LoadingScreen } from "./components/LoadingScreen";
import { Security } from "./pages/Security";
import { Privacy } from "./pages/Privacy";
import { Terms } from "./pages/Terms";
import { Support } from "./pages/Support";
import { AppShell } from "./components/AppShell";
import { MfaAccessGate } from "./components/MfaAccessGate";
import { RecoveryAwarePage } from "./components/RecoveryAwarePage";
import { AssetDetailPage } from "./pages/AssetDetailPage";
import { AssessmentsPage } from "./pages/AssessmentsPage";
import { AssessmentHomePage } from "./pages/AssessmentHomePage";
import { AssetManagement } from "./components/AssetManagement";
import { MissionControl } from "./pages/MissionControl";
import { StartHerePage } from "./pages/StartHerePage";
import { InvertedOpeningPage } from "./pages/InvertedOpeningPage";
import { WorkActionBoard } from "./pages/WorkActionBoard";
import NotificationScreening from "./pages/NotificationScreening";
import { DecisionGovernance } from "./pages/DecisionGovernance";
import { RunsAuditPage } from "./pages/RunsAuditPage";
import { ResearchDashboard } from "./pages/ResearchDashboard";
import { WorkOrderDetailPage } from "./pages/WorkOrderDetailPage";
import { OEEDashboard } from "./pages/OEEDashboard";
import { SettingsPage } from "./pages/SettingsPage";
import { IntegrationsPage } from "./pages/IntegrationsPage";
import { TemplateSelectorPage } from "./pages/TemplateSelectorPage";
import { DeploymentConfiguratorPage } from "./pages/DeploymentConfiguratorPage";
import { AIWorkforce } from "./pages/AIWorkforcePage";
import { CommandCenters } from "./pages/CommandCenters";
import { RiskOperatingSystemPage } from "./pages/RiskOperatingSystemPage";
import { LearningLoop } from "./pages/LearningLoop";
import { Reliability } from "./pages/ReliabilityPage";
import { ReadinessPage } from "./pages/ReadinessPage";
import { OperationalBriefing } from "./pages/OperationalBriefing";
import { AssetOntologyPage } from "./pages/AssetOntologyPage";
import { SyncContextPage } from "./pages/SyncContextPage";
import { AssetTwinsPage } from "./pages/AssetTwinsPage";
import { LifecyclePositionPage } from "./pages/LifecyclePositionPage";
import { ReliabilityByDesignPage } from "./pages/ReliabilityByDesignPage";
import { LifecycleDecisionsPage } from "./pages/LifecycleDecisionsPage";
import { IntervalDecisionsPage } from "./pages/IntervalDecisionsPage";
import { JobPlansPage } from "./pages/JobPlansPage";
import { PmProgrammePage } from "./pages/PmProgrammePage";
import { Stage1PilotPackPage } from "./pages/Stage1PilotPackPage";
import { SchedulingPage } from "./pages/SchedulingPage";
import SyncRecoveryPage from "./pages/SyncRecoveryPage";
import { MaterialsPage } from "./pages/MaterialsPage";
import { HandoverPage } from "./pages/HandoverPage";
import { TurnaroundsPage } from "./pages/TurnaroundsPage";
import { AssetOnboardingHub } from "./pages/AssetOnboardingHub";
import { SecurityAuditLog } from "./pages/SecurityAuditLog";
import { PilotLeads } from "./pages/PilotLeads";
import { KnowledgeBasePage } from "./pages/KnowledgeBasePage";
import { FieldPage } from "./pages/FieldPage";
import { ExecutiveIntelligence } from "./pages/ExecutiveIntelligence";
import { ExecutiveCapitalBriefingPage } from "./pages/ExecutiveCapitalBriefingPage";
import { IntegrationHealthPanel } from "./pages/IntegrationHealthPanel";
import { ValueRealization } from "./pages/ValueRealization";
import { EmergencyMode } from "./pages/EmergencyMode";
import { PlaybooksLibrary } from "./pages/PlaybooksLibrary";
import { TrustExplainability } from "./pages/TrustExplainability";
import { EngineeringModelRegistryPage } from "./pages/EngineeringModelRegistryPage";
import { BenchmarkingPanel } from "./pages/BenchmarkingPanel";
import { AutonomyMaturity } from "./pages/AutonomyMaturity";
import { SyncAiGuardPage } from "./pages/SyncAiGuardPage";
import { OrganizationalMaturityPage } from "./pages/OrganizationalMaturityPage";
import { SetupWizard } from "./pages/SetupWizard";
import { ArtifactWorkspace } from "./pages/ArtifactWorkspace";
import { ApprovalQueue } from "./components/ApprovalQueue";
import { motion, AnimatePresence, MotionConfig } from "framer-motion";
import { useAuth } from "./components/AuthProvider";
import { getRoleHome } from "./lib/roleNavigation";
import { ReviewInvitation } from "./pages/ReviewInvitation";
import { hasWorkspaceMembership } from "./lib/auth";
import { ReliabilityCopilotPage } from "./pages/ReliabilityCopilotPage";
import { FirstCustomerPilotPage } from "./pages/FirstCustomerPilotPage";
import {
  ProductEntryGateway,
  ProductEntryPathsPage,
} from "./pages/ProductEntryPathsPage";
import { DecisionCaseWorkspacePage } from "./pages/DecisionCaseWorkspacePage";
import { GovernedDecisionWorkspacePage } from "./pages/GovernedDecisionWorkspacePage";
import { DevelopCasesPage } from "./pages/DevelopCasesPage";
import { DevelopmentPortfolioPage } from "./pages/DevelopmentPortfolioPage";
import { OperationalReadinessMatrixPage } from "./pages/OperationalReadinessMatrixPage";
import { SystemHandoverPage } from "./pages/SystemHandoverPage";
import { DevelopIntakePage } from "./pages/DevelopIntakePage";
import { DevelopmentCaseWorkspacePage } from "./pages/DevelopmentCaseWorkspacePage";
import { ExecutionReadinessPage } from "./pages/ExecutionReadinessPage";
import { SyncFieldPage } from "./pages/SyncFieldPage";
import { SyncTransitionPage } from "./pages/SyncTransitionPage";
import { GateReviewPage } from "./pages/GateReviewPage";
import { AssuranceCasePage } from "./pages/AssuranceCasePage";
import { safeAuthReturnTo } from "./lib/auth-return";
import { completePublicDraftHandoff } from "./lib/public-draft-handoff";
import {
  persistFirstDecisionHandoff,
  readFirstDecisionDraft,
} from "./lib/onboarding/first-decision-handoff";
import {
  createPersistedDecisionCase,
  isPersistedDecisionCase,
  loadPersistedDecisionCase,
} from "./services/decisionCaseService";
import {
  initialAuthPage,
  pageAfterWorkspaceAuthorization,
  type AuthPage as Page,
} from "./lib/auth-page";

function PublicCopilotExperience({ preserveWorkspaceDestination = false }: { preserveWorkspaceDestination?: boolean }) {
  useEffect(() => {
    document.title = "SyncAI | Governed Engineering Intelligence";
  }, []);

  return <DecisionCaseWorkspacePage publicMode preserveWorkspaceDestination={preserveWorkspaceDestination} />;
}

function DemoPathRedirect() {
  const { user, loading } = useAuth();
  if (loading) return <LoadingScreen />;
  return <Navigate to={user ? "/decision-cases" : "/workspace"} replace />;
}

function AuthenticatedSignInTransition({
  complete,
}: {
  complete: () => void | Promise<void>;
}) {
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void complete();
  }, [complete]);
  return <LoadingScreen />;
}

function ApplicationRoutes() {
  const location = useLocation();
  const navigate = useNavigate();
  const [currentPage, setCurrentPage] = useState<Page>(() =>
    initialAuthPage(window.location.search),
  );
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [signInApproved, setSignInApproved] = useState(false);
  const [loading, setLoading] = useState(true);
  const signInTransition = useRef<Promise<void> | null>(null);
  const signInParams = new URLSearchParams(location.search);
  const signInReturnTo = safeAuthReturnTo(
    signInParams.get("returnTo"),
    window.location.origin,
  );
  const isPasswordRecovery = signInParams.get("mode") === "recovery";

  // Public auth links use client navigation. Follow the current route rather
  // than retaining the page selected when /get-started first mounted.
  useEffect(() => {
    if (location.pathname !== "/") return;
    const selected = initialAuthPage(location.search);
    setCurrentPage((current) => (current === "app" ? current : selected));
  }, [location.pathname, location.search]);

  const selectPublicPage = (page: Page) => {
    const params = new URLSearchParams(location.search);
    if (page === "signin") {
      params.delete("view");
      navigate({ pathname: "/signin", search: params.toString() });
      return;
    }
    params.set("view", page);
    navigate({ pathname: "/", search: params.toString() });
  };

  useEffect(() => {
    let revision = 0;
    let authorizationTimer: ReturnType<typeof setTimeout>;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      const current = ++revision;
      clearTimeout(authorizationTimer);
      if (!session) {
        setIsAuthenticated(false);
        setCurrentPage(page => pageAfterWorkspaceAuthorization(page, false));
        setSignInApproved(false);
        setLoading(false);
        return;
      }
      authorizationTimer = setTimeout(async () => {
        const authorized = await hasWorkspaceMembership(session.user.id);
        if (current !== revision) return;
        setIsAuthenticated(authorized);
        setCurrentPage(page => pageAfterWorkspaceAuthorization(page, authorized));
        if (!authorized || event === "INITIAL_SESSION") setSignInApproved(authorized);
        setLoading(false);
      }, 0);
    });
    return () => {
      ++revision;
      clearTimeout(authorizationTimer);
      subscription.unsubscribe();
    };
  }, []);

  const handleAuthSuccess = async () => {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session || !(await hasWorkspaceMembership(session.user.id))) {
      await supabase.auth.signOut();
      throw new Error(
        "Your identity is verified, but it has not been provisioned into a SyncAI organization.",
      );
    }
    setIsAuthenticated(true);
    setSignInApproved(true);
    setCurrentPage("app");
  };

  useEffect(() => {
    if (location.pathname !== "/signin") signInTransition.current = null;
  }, [location.pathname]);

  const handleSignInSuccess = useCallback(() => {
    if (signInTransition.current) return signInTransition.current;
    const transition = (async () => {
      setIsAuthenticated(true);
      setSignInApproved(true);
      setCurrentPage("app");
      const staged = readFirstDecisionDraft(
        window.sessionStorage,
        signInReturnTo,
      );
      if (staged) {
        // Persist a non-example browser draft onto the canonical Decision Case,
        // then return to that saved case. A failed save keeps the staged draft.
        // This is not an approval and does not execute plant work.
        try {
          const search = signInReturnTo.includes("?")
            ? signInReturnTo.slice(signInReturnTo.indexOf("?"))
            : "";
          const saved = await persistFirstDecisionHandoff(
            staged,
            search,
            signInReturnTo,
            {
              isPersisted: isPersistedDecisionCase,
              create: (seed) => createPersistedDecisionCase(seed, {}),
              // Case state is server-owned (apply_decision_case_command). A draft
              // that was already imported is confirmed by reading the canonical
              // case back, never by overwriting it from the browser.
              save: async (draft) => {
                const canonical = await loadPersistedDecisionCase(draft.id);
                if (!canonical)
                  throw new Error("Saved Decision Case not found");
              },
              storage: window.sessionStorage,
            },
          );
          const destination = completePublicDraftHandoff(
            saved.decisionCase,
            saved.returnTo,
            window.localStorage,
            window.sessionStorage,
          );
          navigate(destination, { replace: true });
          return;
        } catch {
          // Keep the staged case in this tab so a transient failure can be
          // retried without losing the public Decision Case.
        }
      }
      navigate(signInReturnTo, { replace: true });
    })();
    signInTransition.current = transition;
    return transition;
  }, [navigate, signInReturnTo]);

  if (loading) return <LoadingScreen />;

  const pageTransition = {
    initial: { opacity: 0, y: 10 },
    animate: { opacity: 1, y: 0 },
    exit: { opacity: 0, y: -10 },
    transition: { duration: 0.15 },
  };

  return (
    <MotionConfig reducedMotion="user">
      <Routes>
        <Route path="/marketplace/signup" element={<MarketplaceSignup />} />
        <Route path="/marketplace/activate" element={<MarketplaceSignup />} />
        <Route
          path="/marketplace/aws/signup"
          element={<AwsMarketplaceSignup />}
        />
        <Route
          path="/marketplace/salesforce/signup"
          element={<SalesforceSignup />}
        />
        <Route path="/auth/callback/azure" element={<AzureADCallback />} />
        <Route path="/auth/confirm" element={<AuthConfirm />} />
        <Route
          path="/privacy"
          element={
            <Privacy onNavigate={() => window.location.assign("/signin")} />
          }
        />
        <Route
          path="/terms"
          element={
            <Terms onNavigate={() => window.location.assign("/signin")} />
          }
        />
        <Route
          path="/security"
          element={
            <Security onNavigate={() => window.location.assign("/signin")} />
          }
        />
        <Route path="/support" element={<Support />} />
        <Route
          path="/signin"
          element={
            new URLSearchParams(location.hash.slice(1)).has("review_invite") ? (
              <ReviewInvitation
                tokenHash={new URLSearchParams(location.hash.slice(1)).get("review_invite") ?? ""}
                returnTo={signInReturnTo}
              />
            ) : isAuthenticated && signInApproved && !isPasswordRecovery ? (
              <AuthenticatedSignInTransition complete={handleSignInSuccess} />
            ) : (
              <Login
                onSuccess={handleSignInSuccess}
                onTabChange={(page) =>
                  window.location.assign(
                    ["privacy", "terms", "security"].includes(page)
                      ? `/${page}`
                      : `/?view=${page}`,
                  )
                }
              />
            )
          }
        />
        <Route path="/get-started" element={<InvertedOpeningPage />} />
        <Route path="/solutions" element={<ProductEntryPathsPage />} />
        <Route path="/solutions/:entryId" element={<ProductEntryGateway />} />
        <Route path="/setup" element={<FirstCustomerPilotPage />} />
        <Route path="/pilot/reliability" element={<FirstCustomerPilotPage />} />
        <Route
          path="/demo/copilot"
          element={<Navigate to="/workspace" replace />}
        />
        <Route path="/decision-cases/demo" element={<DemoPathRedirect />} />
        <Route path="/workspace" element={<PublicCopilotExperience />} />
        <Route
          path="/capabilities/:capabilityId"
          element={<PublicCopilotExperience />}
        />
        <Route
          path="/workspace/cases/demo"
          element={<Navigate to="/workspace" replace />}
        />
        <Route
          path="/workspace/cases/:caseId"
          element={<DecisionCaseWorkspacePage publicMode />}
        />
        <Route
          path="/*"
          element={
            <AnimatePresence mode="wait">
              {currentPage === "demo" && !isAuthenticated && (
                <motion.div key="demo" {...pageTransition}>
                  <PublicCopilotExperience preserveWorkspaceDestination />
                </motion.div>
              )}
              {currentPage === "signin" && (
                <motion.div key="signin" {...pageTransition}>
                  <Login
                    onSuccess={async () => {
                      await handleAuthSuccess();
                      await handleSignInSuccess();
                    }}
                    onTabChange={selectPublicPage}
                  />
                </motion.div>
              )}
              {currentPage === "signup" && (
                <motion.div key="signup" {...pageTransition}>
                  <Signup
                    onSuccess={handleAuthSuccess}
                    onTabChange={selectPublicPage}
                  />
                </motion.div>
              )}
              {currentPage === "enterprise" && (
                <motion.div key="enterprise" {...pageTransition}>
                  <EnterpriseAccess
                    onSuccess={handleAuthSuccess}
                    onTabChange={selectPublicPage}
                  />
                </motion.div>
              )}
              {currentPage === "app" && isAuthenticated && (
                <motion.div
                  key="app"
                  {...pageTransition}
                  style={{ height: "100vh" }}
                >
                  <AuthenticatedApp />
                </motion.div>
              )}
              {currentPage === "security" && (
                <motion.div key="security" {...pageTransition}>
                  <Security onNavigate={selectPublicPage} />
                </motion.div>
              )}
              {currentPage === "privacy" && (
                <motion.div key="privacy" {...pageTransition}>
                  <Privacy onNavigate={selectPublicPage} />
                </motion.div>
              )}
              {currentPage === "terms" && (
                <motion.div key="terms" {...pageTransition}>
                  <Terms onNavigate={selectPublicPage} />
                </motion.div>
              )}
            </AnimatePresence>
          }
        />
      </Routes>
    </MotionConfig>
  );
}

function AdminGate({ children }: { children: React.ReactElement }) {
  const { profile, loading } = useAuth();
  if (loading)
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-slate-500 text-sm">Loading…</div>
      </div>
    );
  const role = (profile?.role as string) ?? "";
  if (role !== "admin" && role !== "ai_admin") {
    return <Navigate to="/mission-control" replace />;
  }
  return children;
}

function AssessmentGate({ children }: { children: React.ReactElement }) {
  const { profile, loading } = useAuth();
  if (loading)
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-slate-500 text-sm">Loading…</div>
      </div>
    );
  const role = (profile?.role as string) ?? "";
  const allowed = [
    "admin",
    "ai_admin",
    "reliability_engineer",
    "maintenance_manager",
    "planner",
    "assessment_sponsor",
  ];
  if (!allowed.includes(role)) {
    return <Navigate to="/mission-control" replace />;
  }
  return children;
}

function RoleLanding() {
  const { user, profile, loading } = useAuth();
  const [graceExpired, setGraceExpired] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setGraceExpired(true), 5000);
    return () => window.clearTimeout(timer);
  }, []);
  if (loading || (user && !profile && !graceExpired))
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-slate-500 text-sm">Loading…</div>
      </div>
    );
  return <Navigate to={getRoleHome(profile?.role as string)} replace />;
}

function AuthenticatedApp() {
  const navigate = useNavigate();
  const location = useLocation();

  return (
    <MfaAccessGate>
      <AppShell
        currentPath={location.pathname}
        onNavigate={(path) => navigate(path)}
      >
        <ErrorBoundary inline resetKey={location.pathname}>
          <Routes>
            <Route path="/" element={<RoleLanding />} />
            <Route path="/overview" element={<RoleLanding />} />

            <Route path="/start" element={<StartHerePage />} />
            <Route
              path="/mission-control"
              element={
                <RecoveryAwarePage surface="mission">
                  <MissionControl />
                </RecoveryAwarePage>
              }
            />
            <Route path="/command-centers" element={<CommandCenters />} />
            <Route path="/readiness" element={<ReadinessPage />} />
            <Route
              path="/assessments"
              element={
                <AssessmentGate>
                  <AssessmentsPage />
                </AssessmentGate>
              }
            />
            <Route
              path="/assessments/:assessmentId"
              element={
                <AssessmentGate>
                  <AssessmentHomePage />
                </AssessmentGate>
              }
            />
            <Route
              path="/cowork"
              element={<Navigate to="/decision-cases" replace />}
            />
            <Route
              path="/decision-cases"
              element={<GovernedDecisionWorkspacePage />}
            />
            <Route
              path="/decision-cases/demo"
              element={<Navigate to="/decision-cases" replace />}
            />
            {/* D13.07 (overlap-map ruling 15): the signed-in decision
              workspace reads the canonical decisions + scenarios stores;
              localStorage is never a system of record. Old local drafts
              surface in an explicit import/discard banner. The public
              value-proof demo keeps its own sessionStorage surface. */}
            <Route
              path="/decision-cases/:caseId"
              element={<GovernedDecisionWorkspacePage />}
            />

            <Route path="/ai-workforce" element={<AIWorkforce />} />
            <Route
              path="/autonomy"
              element={<Navigate to="/governance" replace />}
            />
            <Route path="/autonomy-maturity" element={<AutonomyMaturity />} />
            <Route path="/approvals" element={<ApprovalQueue />} />
            <Route path="/guard" element={<SyncAiGuardPage />} />
            <Route path="/governance" element={<DecisionGovernance />} />

            <Route path="/assets/:assetId" element={<AssetDetailPage />} />
            <Route path="/assets/ontology" element={<AssetOntologyPage />} />
            <Route path="/assets/twins" element={<AssetTwinsPage />} />
            <Route path="/assets" element={<AssetManagement />} />
            <Route path="/context" element={<SyncContextPage />} />
            <Route path="/onboarding" element={<AssetOnboardingHub />} />
            <Route
              path="/reliability"
              element={
                <RecoveryAwarePage surface="reliability">
                  <Reliability />
                </RecoveryAwarePage>
              }
            />
            <Route
              path="/reliability/intervals"
              element={<IntervalDecisionsPage />}
            />
            <Route
              path="/reliability-copilot"
              element={<ReliabilityCopilotPage />}
            />
            <Route path="/risk" element={<RiskOperatingSystemPage />} />
            <Route path="/job-plans" element={<JobPlansPage />} />
            <Route path="/pm-programme" element={<PmProgrammePage />} />
            <Route path="/stage-1" element={<Stage1PilotPackPage />} />

            <Route path="/lifecycle" element={<LifecyclePositionPage />} />
            <Route
              path="/lifecycle/decisions"
              element={<LifecycleDecisionsPage />}
            />
            <Route path="/design" element={<ReliabilityByDesignPage />} />
            <Route path="/develop" element={<DevelopCasesPage />} />
            <Route
              path="/develop/portfolio"
              element={<DevelopmentPortfolioPage />}
            />
            <Route
              path="/develop/operational-readiness"
              element={<OperationalReadinessMatrixPage />}
            />
            <Route path="/develop/handover" element={<SystemHandoverPage />} />
            <Route path="/develop/new" element={<DevelopIntakePage />} />
            <Route
              path="/develop/cases/:caseId"
              element={<DevelopmentCaseWorkspacePage />}
            />
            {/* Slice 3D: Workflow 2 (D3.31) and the Assurance Case (D13.06).
              Both hang off a case, both reachable from the workspace. */}
            <Route
              path="/develop/cases/:caseId/gates/:gateId/review"
              element={<GateReviewPage />}
            />
            <Route
              path="/develop/cases/:caseId/assurance"
              element={<AssuranceCasePage />}
            />
            {/* Slice 7B: the Execution Readiness board (D13.09) — the surface
              Workflow 4 names (D7.19). Org-wide rather than case-scoped, because
              the person who works it down is a supervisor across cases. */}
            <Route
              path="/execution-readiness"
              element={<ExecutionReadinessPage />}
            />
            {/* Slice 7C: Sync Field composed (D7.16) — work packaging, the
              constraint-free work index and its forward face, workface
              planning, resource demand against capacity, the portfolio
              conflict position and execution readiness, on ONE server-side
              composition that recomputes none of them. The row stays 🟡 and
              the page says why: three of the parts it composes are open. */}
            <Route path="/sync-field" element={<SyncFieldPage />} />
            <Route
              path="/develop/cases/:caseId/transition"
              element={<SyncTransitionPage />}
            />

            <Route
              path="/work/:workOrderId"
              element={
                <RecoveryAwarePage surface="work_order">
                  <WorkOrderDetailPage />
                </RecoveryAwarePage>
              }
            />
            <Route path="/work" element={<WorkActionBoard />} />
            <Route path="/notifications" element={<NotificationScreening />} />
            <Route path="/scheduling" element={<SchedulingPage />} />
            <Route path="/recovery" element={<SyncRecoveryPage />} />
            <Route path="/materials" element={<MaterialsPage />} />
            <Route path="/handover" element={<HandoverPage />} />
            <Route path="/turnarounds" element={<TurnaroundsPage />} />
            <Route path="/briefing" element={<OperationalBriefing />} />

            <Route path="/executive" element={<ExecutiveIntelligence />} />
            <Route
              path="/executive/capital"
              element={<ExecutiveCapitalBriefingPage />}
            />
            <Route
              path="/performance"
              element={<Navigate to="/executive" replace />}
            />
            <Route path="/oee" element={<OEEDashboard />} />
            <Route
              path="/learning-loop"
              element={
                <RecoveryAwarePage surface="learning">
                  <LearningLoop />
                </RecoveryAwarePage>
              }
            />
            <Route
              path="/value"
              element={
                <RecoveryAwarePage surface="value">
                  <ValueRealization />
                </RecoveryAwarePage>
              }
            />
            <Route path="/benchmarking" element={<BenchmarkingPanel />} />
            <Route
              path="/organizational-maturity"
              element={<OrganizationalMaturityPage />}
            />
            <Route path="/trust" element={<TrustExplainability />} />
            <Route
              path="/engineering-models"
              element={<EngineeringModelRegistryPage />}
            />

            <Route path="/integrations" element={<IntegrationsPage />} />
            <Route
              path="/integration-health"
              element={<IntegrationHealthPanel />}
            />
            <Route path="/playbooks" element={<PlaybooksLibrary />} />
            <Route path="/emergency" element={<EmergencyMode />} />
            <Route path="/artifacts" element={<ArtifactWorkspace />} />
            <Route
              path="/setup"
              element={
                <AdminGate>
                  <SetupWizard />
                </AdminGate>
              }
            />
            <Route
              path="/research"
              element={
                <AdminGate>
                  <ResearchDashboard />
                </AdminGate>
              }
            />
            <Route
              path="/runs"
              element={
                <AdminGate>
                  <RunsAuditPage />
                </AdminGate>
              }
            />
            <Route
              path="/deployments/new/configure"
              element={
                <AdminGate>
                  <DeploymentConfiguratorPage />
                </AdminGate>
              }
            />
            <Route
              path="/deployments/new"
              element={
                <AdminGate>
                  <TemplateSelectorPage />
                </AdminGate>
              }
            />
            <Route
              path="/deployments"
              element={
                <AdminGate>
                  <TemplateSelectorPage />
                </AdminGate>
              }
            />
            <Route path="/settings" element={<SettingsPage />} />
            <Route
              path="/security-log"
              element={
                <AdminGate>
                  <SecurityAuditLog />
                </AdminGate>
              }
            />
            <Route
              path="/pilot-leads"
              element={
                <AdminGate>
                  <PilotLeads />
                </AdminGate>
              }
            />

            <Route path="/knowledge" element={<KnowledgeBasePage />} />
            <Route path="/field" element={<FieldPage />} />

            <Route
              path="*"
              element={<Navigate to="/mission-control" replace />}
            />
          </Routes>
        </ErrorBoundary>
      </AppShell>
    </MfaAccessGate>
  );
}

function App() {
  return (
    <BrowserRouter>
      <ApplicationRoutes />
    </BrowserRouter>
  );
}

export default App;
