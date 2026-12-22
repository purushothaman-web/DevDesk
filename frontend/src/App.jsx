import { BrowserRouter, Routes, Route, Navigate, Link } from "react-router-dom";
import Login from "./pages/Login";
import Register from "./pages/Register";
import ForgotPassword from "./pages/ForgotPassword";
import ResetPassword from "./pages/ResetPassword";
import Dashboard from "./pages/Dashboard";
import MyTickets from "./pages/MyTickets";
import AllTickets from "./pages/AllTickets";
import TicketDetail from "./pages/TicketDetail";
import Profile from "./pages/Profile";
import UsersPage from "./pages/UsersPage";
import OrganizationsPage from "./pages/OrganizationsPage";
import SlaSettings from "./pages/SlaSettings";
import HelpCenter from "./pages/HelpCenter";
import FeedbackPage from "./pages/FeedbackPage";
import ProtectedRoute from "./components/ProtectedRoute";
import { useAuth } from "./context/AuthContext";

const RoleRoute = ({ children, allowedRoles }) => {
  const { user } = useAuth();
  if (user && !allowedRoles.includes(user.role)) {
    const fallback = user.role === "USER" ? "/tickets" : "/dashboard";
    return <Navigate to={fallback} replace />;
  }
  return children;
};

const CatchAll = () => {
  const { user } = useAuth();
  const homeHref = !user ? "/login" : user.role === "USER" ? "/tickets" : "/dashboard";
  const homeLabel = !user ? "Go to Login" : user.role === "USER" ? "Go to My Tickets" : "Go to Dashboard";
  return (
    <main className="flex min-h-screen items-center justify-center bg-(--color-bg) p-6 text-center">
      <div className="max-w-md space-y-4 rounded-lg border border-(--color-border) bg-(--color-surface) p-8 shadow-(--shadow-sm)">
        <h1 className="text-xl font-extrabold text-(--color-text)">Page unavailable</h1>
        <p className="text-sm text-(--color-text-soft)">
          This link is unavailable or does not exist in your workspace.
        </p>
        <Link
          to={homeHref}
          className="focus-ring inline-flex min-h-11 items-center justify-center rounded-sm bg-(--color-primary-500) px-5 text-sm font-semibold text-white hover:bg-(--color-primary-600)"
        >
          {homeLabel}
        </Link>
      </div>
    </main>
  );
};

const Home = () => {
  const { user, authReady } = useAuth();
  if (!authReady) {
    return <div className="min-h-screen bg-(--color-bg)" aria-busy="true" />;
  }
  if (user) {
    return <Navigate to={user.role === "USER" ? "/tickets" : "/dashboard"} replace />;
  }
  return <Navigate to="/login" replace />;
};

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/feedback/:token" element={<FeedbackPage />} />
        <Route path="/help" element={<ProtectedRoute><HelpCenter /></ProtectedRoute>} />

        <Route path="/dashboard" element={
          <ProtectedRoute>
            <RoleRoute allowedRoles={["ADMIN", "AGENT", "SUPER_ADMIN"]}>
              <Dashboard />
            </RoleRoute>
          </ProtectedRoute>
        } />
        <Route path="/tickets" element={<ProtectedRoute><MyTickets /></ProtectedRoute>} />
        <Route path="/tickets/all" element={
          <ProtectedRoute>
            <RoleRoute allowedRoles={["ADMIN", "AGENT", "SUPER_ADMIN"]}>
              <AllTickets />
            </RoleRoute>
          </ProtectedRoute>
        } />
        <Route path="/tickets/:id" element={<ProtectedRoute><TicketDetail /></ProtectedRoute>} />
        <Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
        <Route path="/users" element={
          <ProtectedRoute>
            <RoleRoute allowedRoles={["ADMIN", "SUPER_ADMIN"]}>
              <UsersPage />
            </RoleRoute>
          </ProtectedRoute>
        } />
        <Route path="/organizations" element={
          <ProtectedRoute>
            <RoleRoute allowedRoles={["SUPER_ADMIN"]}>
              <OrganizationsPage />
            </RoleRoute>
          </ProtectedRoute>
        } />
        <Route path="/settings/sla" element={
          <ProtectedRoute>
            <RoleRoute allowedRoles={["ADMIN"]}>
              <SlaSettings />
            </RoleRoute>
          </ProtectedRoute>
        } />

        <Route path="*" element={<CatchAll />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
