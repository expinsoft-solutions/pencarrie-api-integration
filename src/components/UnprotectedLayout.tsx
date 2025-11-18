import { FC, ReactNode } from "react";
import { Toaster } from "sonner";

interface UnprotectedLayoutProps {
  children: ReactNode;
}

export const UnprotectedLayout: FC<UnprotectedLayoutProps> = ({ children }) => {
  return (
    <>
      {children}
      <Toaster position="top-right" richColors />
    </>
  );
};

