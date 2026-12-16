import React from "react";
import {
  Archive,
  Code2,
  File,
  FileAudio,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Folder,
  Package,
} from "lucide-react";
import type { FileCategory } from "../../types/filesystem";

interface FileIconProps {
  category: FileCategory;
  extension?: string;
  size?: number;
  className?: string;
}

export const FileIcon: React.FC<FileIconProps> = ({
  category,
  extension = "",
  size = 18,
  className = "",
}) => {
  const ext = extension.toLowerCase();

  if (category === "folder") {
    return (
      <Folder
        size={size}
        className={`text-sky-400 fill-sky-400/20 shrink-0 ${className}`}
      />
    );
  }
  if (category === "images") {
    return <FileImage size={size} className={`text-violet-400 shrink-0 ${className}`} />;
  }
  if (category === "videos") {
    return <FileVideo size={size} className={`text-rose-400 shrink-0 ${className}`} />;
  }
  if (category === "audio") {
    return <FileAudio size={size} className={`text-emerald-400 shrink-0 ${className}`} />;
  }
  if (category === "archives") {
    return <Archive size={size} className={`text-amber-400 shrink-0 ${className}`} />;
  }
  if (category === "installers") {
    return <Package size={size} className={`text-orange-400 shrink-0 ${className}`} />;
  }
  if (category === "code") {
    return <Code2 size={size} className={`text-cyan-400 shrink-0 ${className}`} />;
  }
  if (category === "documents") {
    if (ext === "xls" || ext === "xlsx" || ext === "csv") {
      return <FileSpreadsheet size={size} className={`text-emerald-400 shrink-0 ${className}`} />;
    }
    return <FileText size={size} className={`text-blue-400 shrink-0 ${className}`} />;
  }

  return <File size={size} className={`text-slate-400 shrink-0 ${className}`} />;
};
