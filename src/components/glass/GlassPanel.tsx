import React from "react";

interface GlassPanelProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: "shell" | "canvas" | "pill";
}

export const GlassPanel: React.FC<GlassPanelProps> = ({
  variant = "canvas",
  className = "",
  children,
  ...props
}) => {
  const variantClass =
    variant === "shell"
      ? "glass-shell rounded-[28px]"
      : variant === "pill"
      ? "glass-pill-bar rounded-full"
      : "glass-panel rounded-[24px]";

  return (
    <div className={`${variantClass} ${className}`} {...props}>
      {children}
    </div>
  );
};
