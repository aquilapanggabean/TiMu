import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { WorkspaceProvider } from './context/WorkspaceContext';
import { PageSkeleton } from './components/StateBlocks';
import { Toaster } from 'sonner';

// Route-level code splitting so Landing Page (/) stays well under 180 KB gzipped
const GatewayPage = lazy(() =>
  import('./pages/GatewayPage').then((m) => ({ default: m.GatewayPage }))
);
const AuthPage = lazy(() =>
  import('./pages/AuthPage').then((m) => ({ default: m.AuthPage }))
);
const VerifyCertificatePage = lazy(() =>
  import('./pages/VerifyCertificatePage').then((m) => ({ default: m.VerifyCertificatePage }))
);
const LegalPage = lazy(() =>
  import('./pages/LegalPage').then((m) => ({ default: m.LegalPage }))
);
const AppShell = lazy(() =>
  import('./components/AppShell').then((m) => ({ default: m.AppShell }))
);

const UmkmDashboardPage = lazy(() =>
  import('./pages/UmkmDashboardPage').then((m) => ({ default: m.UmkmDashboardPage }))
);
const UmkmNewProjectPage = lazy(() =>
  import('./pages/UmkmNewProjectPage').then((m) => ({ default: m.UmkmNewProjectPage }))
);
const EmployerDiscoverPage = lazy(() =>
  import('./pages/EmployerDiscoverPage').then((m) => ({ default: m.EmployerDiscoverPage }))
);
const EmployerProjectsPage = lazy(() =>
  import('./pages/EmployerProjectsPage').then((m) => ({ default: m.EmployerProjectsPage }))
);
const EmployerBillingPage = lazy(() =>
  import('./pages/EmployerBillingPage').then((m) => ({ default: m.EmployerBillingPage }))
);
const ChatPage = lazy(() =>
  import('./pages/ChatPage').then((m) => ({ default: m.ChatPage }))
);

const TalentFirstQuestPage = lazy(() =>
  import('./pages/TalentFirstQuestPage').then((m) => ({ default: m.TalentFirstQuestPage }))
);
const TalentDashboardPage = lazy(() =>
  import('./pages/TalentDashboardPage').then((m) => ({ default: m.TalentDashboardPage }))
);
const TalentOpportunitiesPage = lazy(() =>
  import('./pages/TalentOpportunitiesPage').then((m) => ({ default: m.TalentOpportunitiesPage }))
);
const TalentMyProjectsPage = lazy(() =>
  import('./pages/TalentMyProjectsPage').then((m) => ({ default: m.TalentMyProjectsPage }))
);
const TalentProfilePage = lazy(() =>
  import('./pages/TalentProfilePage').then((m) => ({ default: m.TalentProfilePage }))
);
const TalentWalletPage = lazy(() =>
  import('./pages/TalentWalletPage').then((m) => ({ default: m.TalentWalletPage }))
);

const WorkspaceHubPage = lazy(() =>
  import('./pages/WorkspaceHubPage').then((m) => ({ default: m.WorkspaceHubPage }))
);
const WorkspaceProjectPage = lazy(() =>
  import('./pages/WorkspaceProjectPage').then((m) => ({ default: m.WorkspaceProjectPage }))
);
const WorkspaceBoardPage = lazy(() =>
  import('./pages/WorkspaceBoardPage').then((m) => ({ default: m.WorkspaceBoardPage }))
);
const WorkspaceDisputePage = lazy(() =>
  import('./pages/WorkspaceDisputePage').then((m) => ({ default: m.WorkspaceDisputePage }))
);

const AdminOverviewPage = lazy(() =>
  import('./pages/admin/AdminOverviewPage').then((m) => ({ default: m.AdminOverviewPage }))
);
const AdminDisputesPage = lazy(() =>
  import('./pages/admin/AdminDisputesPage').then((m) => ({ default: m.AdminDisputesPage }))
);
const AdminFinancePage = lazy(() =>
  import('./pages/admin/AdminFinancePage').then((m) => ({ default: m.AdminFinancePage }))
);
const AdminUsersPage = lazy(() =>
  import('./pages/admin/AdminUsersPage').then((m) => ({ default: m.AdminUsersPage }))
);
const AdminAuditPage = lazy(() =>
  import('./pages/admin/AdminAuditPage').then((m) => ({ default: m.AdminAuditPage }))
);

const RouteFallback: React.FC = () => (
  <div className="min-h-screen bg-canvas text-ink p-4 sm:p-8">
    <div className="mx-auto max-w-[1160px]">
      <PageSkeleton />
    </div>
  </div>
);

function withAppShell(node: React.ReactNode) {
  return <AppShell>{node}</AppShell>;
}

export default function App() {
  return (
    <ErrorBoundary>
      <WorkspaceProvider>
        <BrowserRouter>
          <Suspense fallback={<RouteFallback />}>
            <Routes>
              {/* Public Entry, Verification & Legal */}
              <Route path="/" element={<GatewayPage />} />
              <Route path="/login" element={<AuthPage mode="login" />} />
              <Route path="/signup" element={<AuthPage mode="signup" />} />
              <Route path="/verify/:code" element={<VerifyCertificatePage />} />
              <Route path="/legal/terms" element={<LegalPage section="terms" />} />
              <Route path="/legal/privacy" element={<LegalPage section="privacy" />} />
              <Route path="/legal/escrow-policy" element={<LegalPage section="escrow" />} />

              {/* Spec Release 1.0 UMKM Routes */}
              <Route path="/umkm/dashboard" element={withAppShell(<UmkmDashboardPage />)} />
              <Route path="/umkm/talents" element={withAppShell(<EmployerDiscoverPage />)} />
              <Route path="/umkm/projects/new" element={withAppShell(<UmkmNewProjectPage />)} />
              <Route path="/umkm/billing" element={withAppShell(<EmployerBillingPage />)} />

              {/* Spec Release 1.0 Talent Routes */}
              <Route path="/talent/dashboard" element={withAppShell(<TalentDashboardPage />)} />
              <Route path="/talent/wallet" element={withAppShell(<TalentWalletPage />)} />
              <Route path="/talent/first-quest" element={withAppShell(<TalentFirstQuestPage />)} />
              <Route path="/talent/projects" element={withAppShell(<TalentOpportunitiesPage />)} />
              <Route path="/talent/opportunities" element={withAppShell(<TalentOpportunitiesPage />)} />
              <Route path="/talent/my-projects" element={withAppShell(<TalentMyProjectsPage />)} />
              <Route path="/talent/chat" element={withAppShell(<TalentMyProjectsPage initialTab="chat" />)} />
              <Route path="/talent/profile" element={withAppShell(<TalentProfilePage />)} />

              {/* Spec Release 1.0 Shared Project Workspace & Full-Screen Monitoring Mode */}
              <Route path="/workspace" element={withAppShell(<WorkspaceHubPage />)} />
              <Route path="/workspace/:id" element={withAppShell(<WorkspaceProjectPage />)} />
              <Route path="/workspace/:id/board" element={<WorkspaceBoardPage />} />
              <Route path="/workspace/:id/dispute" element={withAppShell(<WorkspaceDisputePage />)} />

              {/* Lazy-loaded Operations & Dispute Mediation Admin Console */}
              <Route path="/admin" element={<AdminOverviewPage />} />
              <Route path="/admin/disputes" element={<AdminDisputesPage />} />
              <Route path="/admin/finance" element={<AdminFinancePage />} />
              <Route path="/admin/users" element={<AdminUsersPage />} />
              <Route path="/admin/audit" element={<AdminAuditPage />} />

              {/* Backward-Compatible Employer Route Aliases */}
              <Route path="/employer/discover" element={withAppShell(<EmployerDiscoverPage />)} />
              <Route path="/employer/projects" element={withAppShell(<EmployerProjectsPage />)} />
              <Route path="/employer/chat" element={withAppShell(<ChatPage role="employer" />)} />
              <Route path="/employer/profile" element={withAppShell(<EmployerBillingPage />)} />
              <Route path="/employer/billing" element={withAppShell(<EmployerBillingPage />)} />

              {/* Fallback */}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
        <Toaster richColors position="top-right" />
      </WorkspaceProvider>
    </ErrorBoundary>
  );
}
