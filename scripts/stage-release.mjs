import { cp, mkdir, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const platform = process.argv[2];
const configs = {
  windows: {
    bundleDirectory: path.join(projectRoot, "src-tauri", "target"),
    extension: "-setup.exe",
    bundleType: "nsis",
    output: path.join(projectRoot, "release", "windows", "Application-Setup.exe"),
  },
  macos: {
    bundleDirectory: path.join(projectRoot, "src-tauri", "target", "universal-apple-darwin"),
    extension: ".dmg",
    bundleType: "dmg",
    output: path.join(projectRoot, "release", "macos", "Application.dmg"),
  },
};

const config = configs[platform];
if (!config) {
  throw new Error("Usage: node scripts/stage-release.mjs <windows|macos>");
}

async function findArtifacts(directory, found = []) {
  const entries = await readdir(directory, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      await findArtifacts(entryPath, found);
      continue;
    }
    if (
      entry.isFile() &&
      entry.name.toLowerCase().endsWith(config.extension) &&
      entryPath.toLowerCase().includes(`${path.sep}bundle${path.sep}${config.bundleType}${path.sep}`)
    ) {
      found.push(entryPath);
    }
  }
  return found;
}

const artifacts = await findArtifacts(config.bundleDirectory);
if (artifacts.length === 0) {
  throw new Error(`No ${platform} installer found under ${config.bundleDirectory}`);
}
const artifact = (
  await Promise.all(
    artifacts.map(async (artifactPath) => ({
      artifactPath,
      modifiedAt: (await stat(artifactPath)).mtimeMs,
    })),
  )
).sort((a, b) => b.modifiedAt - a.modifiedAt)[0].artifactPath;

await mkdir(path.dirname(config.output), { recursive: true });
await cp(artifact, config.output);
console.log(`Staged ${artifact} -> ${config.output}`);
