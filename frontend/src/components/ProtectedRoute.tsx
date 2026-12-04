import { Navigate, Outlet, useLocation } from "react-router";
import { useAuth } from "../auth/useAuth";
import { LoadingState } from "./Feedback";

export function ProtectedRoute() {
  const { session } = useAuth();
  const location = useLocation();
  if (session.status === "loading") return <LoadingState label="Carregando sessão…" />;
  if (session.status === "anonymous") return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <Outlet />;
}

export function PublicOnlyRoute() {
  const { session } = useAuth();
  if (session.status === "loading") return <LoadingState label="Carregando sessão…" />;
  if (session.status === "authenticated") return <Navigate to="/" replace />;
  return <Outlet />;
}
