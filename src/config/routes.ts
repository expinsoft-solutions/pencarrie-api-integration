/**
 * Centralized route protection configuration
 * Add routes here to automatically protect them
 */

// Protected page routes (require authentication)
export const protectedRoutes = [
  "/",
  "/products",
  "/orders",
  "/dashboard",
] as const;

// Protected API routes (require authentication)
export const protectedApiRoutes = [
  "/api/products",
  "/api/orders",
  "/api/user",
] as const;

// Public routes (accessible without authentication)
export const publicRoutes = [
  "/auth/login",
  "/auth/signup",
] as const;

const AUTH_PREFIX = "/auth";

/**
 * Check if a route is protected
 * @param pathname - The pathname to check
 * @returns true if the route requires authentication
 */
export function isProtectedRoute(pathname: string): boolean {
  // Always allow auth routes
  if (pathname.startsWith(AUTH_PREFIX)) {
    return false;
  }

  // Check for exact match first (for root route)
  if (pathname === "/") {
    return protectedRoutes.includes("/");
  }

  // Check if pathname starts with any protected route (excluding root)
  return protectedRoutes
    .filter((route) => route !== "/")
    .some((route) => pathname.startsWith(route));
}

/**
 * Check if an API route is protected
 * @param pathname - The API pathname to check
 * @returns true if the API route requires authentication
 */
export function isProtectedApiRoute(pathname: string): boolean {
  return protectedApiRoutes.some((route) => pathname.startsWith(route));
}

