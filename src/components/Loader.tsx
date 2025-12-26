import { FC } from "react";

interface LoaderProps {
  message?: string;
}

export const Loader: FC<LoaderProps> = ({ message = "Loading products..." }) => {
  return (
    <div className="flex flex-col items-center justify-center p-12 w-full h-full min-h-[300px]">
      <div className="relative w-12 h-12">
        {/* Outer ring */}
        <div 
          className="absolute top-0 left-0 w-full h-full border-4 rounded-full"
          style={{ borderColor: "rgba(124, 58, 237, 0.1)" }}
        ></div>
        {/* Spinning ring */}
        <div 
          className="absolute top-0 left-0 w-full h-full border-4 rounded-full animate-spin"
          style={{ 
            borderTopColor: "#7C3AED", 
            borderRightColor: "transparent", 
            borderBottomColor: "transparent", 
            borderLeftColor: "transparent" 
          }}
        ></div>
      </div>
      {message && (
        <p 
          className="mt-4 text-sm font-medium animate-pulse"
          style={{ color: "#4B5563" }}
        >
          {message}
        </p>
      )}
    </div>
  );
};
