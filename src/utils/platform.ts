export function isMacOS(): boolean {
  return /Macintosh|Mac OS X|MacPPC|MacIntel/i.test(
    `${navigator.userAgent} ${navigator.platform}`,
  );
}

export function getDefaultFileSystemRoot(): string {
  return isMacOS() ? "/" : "C:\\";
}

export function getDefaultUserRoot(): string {
  return isMacOS() ? "/Users" : "C:\\Users";
}

export function joinPlatformPath(base: string, child: string): string {
  const separator = isMacOS() ? "/" : "\\";
  const trimmedBase = base.replace(/[\\/]+$/, "");
  const trimmedChild = child.replace(/^[\\/]+/, "");
  return `${trimmedBase || separator}${separator}${trimmedChild}`;
}
