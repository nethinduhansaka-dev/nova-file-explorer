import React from "react";

interface GlassButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "pill" | "active-pill" | "amber" | "icon-circle" | "ghost";
  size?: "sm" | "md" | "lg";
}

export const GlassButton: React.FC<GlassButtonProps> = ({
  variant = "pill",
  size = "md",
  className = "",
  children,
  ...props
}) => {
  const sizeClass =
    variant === "icon-circle"
      ? size === "sm"
        ? "w-8 h-8"
        : size === "lg"
        ? "w-11 h-11"
        : "w-10 h-10"
      : size === "sm"
      ? "px-3 py-1.5 text-xs"
      : size === "lg"
      ? "px-5 py-2.5 text-sm"
      : "px-4 py-2 text-xs";

  const variantClass =
    variant === "active-pill"
      ? "bg-white text-slate-900 shadow-pill font-semibold"
      : variant === "amber"
      ? "bg-[#f29900] text-white shadow-sm hover:bg-[#df8c00] font-semibold"
      : variant === "icon-circle"
      ? "glass-pill-bar text-nova-text hover:bg-white/70 dark:hover:bg-white/15 flex items-center justify-center"
      : variant === "ghost"
      ? "text-nova-muted hover:text-nova-text hover:bg-white/40 dark:hover:bg-white/10"
      : "glass-pill-bar text-nova-text hover:bg-white/75 dark:hover:bg-white/15 font-medium";

  return (
    <button
      type="button"
      className={`rounded-full transition-all duration-150 inline-flex items-center justify-center gap-1.5 disabled:opacity-40 disabled:pointer-events-none ${sizeClass} ${variantClass} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
};
