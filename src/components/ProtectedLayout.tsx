import { FC, ReactNode } from "react";
import { Toaster } from "sonner";
import { Navbar } from "./Navbar";

interface ProtectedLayoutProps {
  children: ReactNode;
}

export const ProtectedLayout: FC<ProtectedLayoutProps> = ({ children }) => {
  return (
    <>
      <Navbar />
      {children}
      <Toaster position="top-right" richColors />
    </>
  );
};

