import React from "react";
import { Search, X } from "lucide-react";

interface GlassSearchBarProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit?: () => void;
  placeholder?: string;
  inputRef?: React.RefObject<HTMLInputElement | null>;
  className?: string;
}

export const GlassSearchBar: React.FC<GlassSearchBarProps> = ({
  value,
  onChange,
  onSubmit,
  placeholder = "Search files... (Ctrl+K)",
  inputRef,
  className = "",
}) => {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit?.();
      }}
      className={`relative flex items-center ${className}`}
    >
      <Search
        size={15}
        className="absolute left-4 top-1/2 -translate-y-1/2 text-nova-muted pointer-events-none"
      />
      <input
        ref={inputRef}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label="Search files"
        className="w-full h-10 pl-10 pr-8 rounded-full bg-white/45 dark:bg-white/10 border border-white/55 dark:border-white/15 focus:border-nova-amber/70 focus:bg-white/70 dark:focus:bg-white/15 text-xs text-nova-text placeholder:text-nova-muted outline-none transition shadow-sm"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label="Clear search"
          className="absolute right-3 top-1/2 -translate-y-1/2 text-nova-muted hover:text-nova-text transition"
        >
          <X size={13} />
        </button>
      )}
    </form>
  );
};
