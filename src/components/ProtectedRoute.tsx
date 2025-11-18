import { useSession } from "next-auth/react";
import { useRouter } from "next/router";
import { ReactNode, useEffect, useState } from "react";
import { LoadingBar } from "./LoadingBar";

const DEFAULT_REDIRECT = "/auth/login";

interface ProtectedRouteProps {
  children: ReactNode;
  redirectTo?: string;
}

/**
 * Client-side route protection component
 * Redirects unauthenticated users to login page
 */
export function ProtectedRoute({
  children,
  redirectTo = DEFAULT_REDIRECT,
}: ProtectedRouteProps) {
  const { data: session, status } = useSession();
  const router = useRouter();
  const [isRedirecting, setIsRedirecting] = useState(false);

  useEffect(() => {
    if (status === "unauthenticated") {
      setIsRedirecting(true);
      router.replace(redirectTo);
    }
  }, [status, router, redirectTo]);

  // Show loading while checking session or redirecting
  if (status === "loading" || isRedirecting || status === "unauthenticated") {
    return <LoadingBar loading={true} />;
  }

  // Only render children if authenticated
  if (status === "authenticated" && session) {
    return <>{children}</>;
  }

  // Fallback loading state
  return <LoadingBar loading={true} />;
}

