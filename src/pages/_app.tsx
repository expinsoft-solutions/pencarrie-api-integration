import "../styles/style.css";

import type { AppProps } from "next/app";
import { useRouter } from "next/router";
import { SessionProvider } from "next-auth/react";
import { ProtectedLayout } from "../components/ProtectedLayout";
import { UnprotectedLayout } from "../components/UnprotectedLayout";

const AUTH_PATH_PREFIX = "/auth";

function MyApp({ Component, pageProps }: AppProps) {
  const router = useRouter();
  const isAuthPage = router.pathname.startsWith(AUTH_PATH_PREFIX);

  return (
    <SessionProvider session={pageProps.session}>
      {isAuthPage ? (
        <UnprotectedLayout>
          <Component {...pageProps} />
        </UnprotectedLayout>
      ) : (
        <ProtectedLayout>
          <Component {...pageProps} />
        </ProtectedLayout>
      )}
    </SessionProvider>
  );
}

export default MyApp;
