import React from "react";

interface GlassCardProps extends React.HTMLAttributes<HTMLDivElement> {
  interactive?: boolean;
}

export const GlassCard: React.FC<GlassCardProps> = ({
  interactive = false,
  className = "",
  children,
  ...props
}) => {
  return (
    <div
      className={`glass-card rounded-[20px] ${
        interactive ? "cursor-pointer hover:-translate-y-0.5 active:translate-y-0" : ""
      } ${className}`}
      {...props}
    >
      {children}
    </div>
  );
};
