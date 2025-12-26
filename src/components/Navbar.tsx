import { signOut, useSession } from "next-auth/react";
import Link from "next/link";
import { useRouter } from "next/router";
import { FC, useEffect, useRef, useState } from "react";

const NAV_PAGES = [
  { 
    name: "Products", 
    href: "/products",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
      </svg>
    )
  },
  { 
    name: "Orders", 
    href: "/orders",
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
      </svg>
    )
  },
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
      await signOut({ redirect: false });
      router.push(LOGIN_PATH);
    } catch (error) {
      console.error("Logout error:", error);
      router.push(LOGIN_PATH);
    }
  };

  const userName =
    session?.user?.name || session?.user?.email || DEFAULT_USER_NAME;

  return (
    <nav className="sticky top-0 z-[100] w-full bg-[#6366F1] shadow-[0_4px_20px_-5px_rgba(0,0,0,0.1)] transition-all duration-300">
      <div className="max-w-9xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex h-16 items-center justify-between">
          {/* Logo / Branding */}
          <div className="flex-shrink-0 flex items-center gap-2 group">
            <Link href="/" className="flex items-center gap-2 no-underline">
              <span className="text-white font-extrabold text-2xl tracking-tight hidden sm:block hover:scale-105 transition-transform duration-200">
                Shop<span className="text-white/80">Wear</span>
              </span>
            </Link>
          </div>

          {/* Navigation Links */}
          <div className="flex-1 flex justify-center">
            <div className="flex items-center bg-white/10 p-1 rounded-full border border-white/10 backdrop-blur-sm">
              {NAV_PAGES.map((page) => {
                const isCurrent = currentPath === page.href;
                return (
                  <Link href={page.href} key={page.name}>
                    <span
                      className={`flex items-center gap-2 px-6 py-2 rounded-full text-sm font-bold transition-all duration-300 cursor-pointer ${
                        isCurrent
                          ? "bg-white text-[#6366F1] shadow-lg scale-105"
                          : "text-white/80 hover:text-white hover:bg-white/10"
                      }`}
                    >
                      <span className={`${isCurrent ? "text-[#6366F1]" : "text-white/60 transition-colors"}`}>
                        {page.icon}
                      </span>
                      {page.name}
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>

          {/* User Menu */}
          <div className="flex-shrink-0 flex items-center gap-4">
            {session && (
              <div className="relative" ref={dropdownRef}>
                <button
                  onClick={() => setIsDropdownOpen(!isDropdownOpen)}
                  className="flex items-center gap-3 p-1 pr-4 rounded-full border border-white/20 bg-white/10 hover:bg-white/20 transition-all duration-200 group backdrop-blur-sm"
                >
                  <div className="w-8 h-8 rounded-full bg-white flex items-center justify-center text-[#6366F1] text-sm font-black shadow-md transition-transform group-hover:scale-110">
                    {userName.charAt(0).toUpperCase()}
                  </div>
                  <span className="hidden md:block text-sm font-bold text-white tracking-wide">
                    {userName}
                  </span>
                  <svg
                    className={`w-4 h-4 text-white/70 transition-transform duration-300 ${isDropdownOpen ? "rotate-180" : ""}`}
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" />
                  </svg>
                </button>

                {/* Dropdown Menu */}
                {isDropdownOpen && (
                  <div className="absolute right-0 mt-3 w-56 bg-white rounded-2xl shadow-[0_10px_40px_-10px_rgba(0,0,0,0.2)] py-2 z-50 border border-gray-100 transform origin-top-right transition-all animate-in fade-in zoom-in duration-200">
                    <div className="px-4 py-3 border-b border-gray-50 bg-gray-50/50 rounded-t-2xl mb-1">
                      <p className="text-sm font-bold text-gray-900 truncate">{userName}</p>
                      <p className="text-xs text-gray-500 truncate">{session.user?.email}</p>
                    </div>
                    
                    <button
                      onClick={handleLogout}
                      disabled={isLoggingOut}
                      className="w-full text-left px-4 py-2.5 text-sm font-bold text-red-500 hover:bg-red-50 transition-colors flex items-center gap-3 disabled:opacity-50"
                    >
                      {isLoggingOut ? (
                        <>
                          <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24">
                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                          </svg>
                          <span>Logging out...</span>
                        </>
                      ) : (
                        <>
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                          </svg>
                          <span>Sign Out</span>
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </nav>
  );
};
