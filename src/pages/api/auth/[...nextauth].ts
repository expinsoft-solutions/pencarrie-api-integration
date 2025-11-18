import NextAuth, { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import User from "../../../server/models/User";

const SIGN_IN_PATH = "/auth/login";

// Validate required environment variables
if (!process.env.NEXTAUTH_SECRET) {
  throw new Error(
    "NEXTAUTH_SECRET is required. Please set it in your environment variables."
  );
}

/**
 * NextAuth configuration with credentials provider
 */
export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) {
          return null;
        }

        try {
          // Find user by email (case-insensitive)
          const user = await User.findOne({
            where: { email: credentials.email.toLowerCase() },
          });

          if (!user) {
            return null;
          }

          // Verify password
          const isPasswordValid = await user.checkPassword(
            credentials.password
          );

          if (!isPasswordValid) {
            return null;
          }

          // Return user object for NextAuth session
          return {
            id: user.id.toString(),
            email: user.email,
            name: user.name || user.email,
          };
        } catch (error) {
          console.error("Authentication error:", error);
          return null;
        }
      },
    }),
  ],
  session: {
    strategy: "jwt",
    maxAge: 30 * 60, // 30 minutes - session expires after 30 minutes of inactivity
    updateAge: 5 * 60, // 5 minutes - extend session expiration every 5 minutes when user is active
  },
  pages: {
    signIn: SIGN_IN_PATH,
  },
  cookies: {
    sessionToken: {
      name: `${
        process.env.NODE_ENV === "production" ? "__Secure-" : ""
      }next-auth.session-token`,
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: process.env.NODE_ENV === "production", // HTTPS only in production
      },
    },
  },
  callbacks: {
    async jwt({ token, user }) {
      // Initial sign in - set user data and issued at time
      if (user) {
        token.id = user.id;
        token.email = user.email;
        token.iat = Math.floor(Date.now() / 1000); // Issued at time
      }

      // Handle token refresh for updateAge
      // NextAuth automatically handles this, but we ensure iat is set
      if (!token.iat) {
        token.iat = Math.floor(Date.now() / 1000);
      }

      return token;
    },
    async session({ session, token }) {
      // Ensure token is valid before creating session
      if (!token || !token.id) {
        return session;
      }

      if (session.user) {
        session.user.id = token.id as string;
        session.user.email = token.email as string;
      }
      return session;
    },
  },
  secret: process.env.NEXTAUTH_SECRET,
};

export default NextAuth(authOptions);
