import { signOut, useSession } from "next-auth/react";
import Link from "next/link";
import { useRouter } from "next/router";
import { FC, useEffect, useRef, useState } from "react";

const NAV_PAGES = [
  { name: "Products", href: "/products" },
  { name: "Orders", href: "/orders" },
] as const;

const LOGIN_PATH = "/auth/login";
const DEFAULT_USER_NAME = "User";

export const Navbar: FC = () => {
  const router = useRouter();
  const currentPath = router.pathname;
  const { data: session } = useSession();
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsDropdownOpen(false);
      }
    }

    if (isDropdownOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isDropdownOpen]);

  const handleLogout = async () => {
    try {
      setIsLoggingOut(true);
      setIsDropdownOpen(false);

      // Sign out and redirect to login page
      await signOut({
        redirect: false,
        // callbackUrl: LOGIN_PATH,  
      });

      // Manually redirect to login page
      router.push(LOGIN_PATH);
    } catch (error) {
      console.error("Logout error:", error);
      // Even if there's an error, try to redirect
      router.push(LOGIN_PATH);
    }
  };

  const userName =
    session?.user?.name || session?.user?.email || DEFAULT_USER_NAME;

  return (
    <nav className="bg-gradient-to-r from-purple-600 to-purple-700 shadow-lg border-b-2 border-purple-800/30 w-full relative">
      {/* Depth effect with subtle overlay */}
      <div className="absolute inset-0 bg-gradient-to-b from-white/10 to-transparent pointer-events-none"></div>
      
      <div className="container mx-auto flex items-center justify-between p-4 relative z-10">
        {/* Homepage Button - Left */}
        <div className="flex-shrink-0">
          <Link href="/">
            <span className="text-white font-extrabold text-xl cursor-pointer hover:text-purple-200 transition-colors duration-200 px-3 py-2 rounded-lg hover:bg-white/10">
              Homepage
            </span>
          </Link>
        </div>

        {/* Navigation Links - Center */}
        <div className="flex-1 flex justify-center">
          <ul className="flex space-x-2">
            {NAV_PAGES.map((page) => {
              const isCurrent = currentPath === page.href;
              return (
                <li key={page.name}>
                  <Link href={page.href}>
                    <span
                      className={`px-4 py-2 font-medium text-white cursor-pointer transition-all duration-200 relative ${
                        isCurrent
                          ? "font-semibold border-b-2 border-white"
                          : "hover:opacity-80"
                      }`}
                    >
                      {page.name}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>

        {/* User Menu - Right */}
        <div className="flex-shrink-0">
          {session && (
            <div className="relative" ref={dropdownRef}>
              <button
                onClick={() => setIsDropdownOpen(!isDropdownOpen)}
                className="flex items-center space-x-2 text-white hover:text-purple-200 transition-all duration-200 px-4 py-2 rounded-lg hover:bg-white/10 font-medium"
              >
                <span>{userName}</span>
                <svg
                  className={`w-4 h-4 transition-transform duration-200 ${isDropdownOpen ? "rotate-180" : ""}`}
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M19 9l-7 7-7-7"
                  />
                </svg>
              </button>

              {/* Dropdown Menu */}
              {isDropdownOpen && (
                <div className="absolute right-0 mt-2 w-48 bg-white rounded-lg shadow-xl py-1 z-50 border border-gray-200">
                  <div className="px-4 py-2 border-b border-gray-200 bg-gray-50 rounded-t-lg">
                    <p className="text-sm font-medium text-gray-900">{userName}</p>
                    <p className="text-xs text-gray-500">{session.user?.email}</p>
                  </div>
                  <button
                    onClick={handleLogout}
                    disabled={isLoggingOut}
                    className="w-full text-left px-4 py-2 text-sm text-red-600 hover:bg-red-50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center space-x-2"
                  >
                    {isLoggingOut ? (
                      <>
                        <svg
                          className="animate-spin h-4 w-4"
                          xmlns="http://www.w3.org/2000/svg"
                          fill="none"
                          viewBox="0 0 24 24"
                        >
                          <circle
                            className="opacity-25"
                            cx="12"
                            cy="12"
                            r="10"
                            stroke="currentColor"
                            strokeWidth="4"
                          ></circle>
                          <path
                            className="opacity-75"
                            fill="currentColor"
                            d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                          ></path>
                        </svg>
                        <span>Logging out...</span>
                      </>
                    ) : (
                      <span>Logout</span>
                    )}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </nav>
  );
};
