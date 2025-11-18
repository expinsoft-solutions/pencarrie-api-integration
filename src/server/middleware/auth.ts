import { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth";
import { isProtectedApiRoute } from "../../config/routes";
import { authOptions } from "../../pages/api/auth/[...nextauth]";

export interface AuthenticatedRequest extends NextApiRequest {
  user: {
    id: string;
    email: string;
    name?: string | null;
  };
}

const UNAUTHORIZED_MESSAGE = "Unauthorized - Please sign in";

/**
 * Middleware to protect API routes
 * Returns the authenticated request if valid, otherwise sends 401 response
 * @param req - Next.js API request
 * @param res - Next.js API response
 * @returns Authenticated request or null if unauthorized
 */
export async function requireAuth(
  req: NextApiRequest,
  res: NextApiResponse
): Promise<AuthenticatedRequest | null> {
  const session = await getServerSession(req, res, authOptions);

  if (!session?.user) {
    res.status(401).json({ error: UNAUTHORIZED_MESSAGE });
    return null;
  }

  // Attach user to request object
  (req as AuthenticatedRequest).user = {
    id: session.user.id,
    email: session.user.email || "",
    name: session.user.name || null,
  };

  return req as AuthenticatedRequest;
}

/**
 * Wrapper function to protect API route handlers
 * Automatically checks if route is in protectedApiRoutes config
 * @param handler - API route handler function
 * @returns Wrapped handler with authentication check
 */
export function withAuth(
  handler: (
    req: AuthenticatedRequest,
    res: NextApiResponse
  ) => Promise<void> | void
) {
  return async (req: NextApiRequest, res: NextApiResponse) => {
    // Check if this API route is protected
    const pathname = req.url?.split("?")[0] || "";

    if (isProtectedApiRoute(pathname)) {
      const authenticatedReq = await requireAuth(req, res);

      if (!authenticatedReq) {
        return; // Response already sent by requireAuth
      }

      return handler(authenticatedReq, res);
    }

    // Route is not protected, proceed normally
    return handler(req as AuthenticatedRequest, res);
  };
}
