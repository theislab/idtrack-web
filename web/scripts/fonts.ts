// The site's own font files (src/fonts/), trimmed to what the site sets by scripts/fonts.py (which says how and why): the
// serif, made from Source Serif 4 and named as its licence asks, and the slanted plain letters of Inter; each with its
// licence's text beside it. src/fonts/made.json records the package each was made from and the digest of its sources and
// of each file, so that the check needs no Python: it fails when a package's files or the script changed since the files
// were made, or a file was changed by hand.
//
//   npm run fonts          make the files again (needs uv, SETUP.md section 1; it fetches the script's two packages)
//   npm run fonts:check    fail when the files are not what the current packages and script give
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { fontCopyright, fontText } from "./licences.ts";

const web = fileURLToPath(new URL("..", import.meta.url));
const to = `${web}src/fonts`;
const folderOf = (file: string) => dirname(fileURLToPath(file));

const FONTS = [
  {
    family: "IDTrack Serif",
    package: "@fontsource-variable/source-serif-4",
    folder: folderOf(import.meta.resolve("@fontsource-variable/source-serif-4/package.json")),
    from: ["source-serif-4-latin-opsz-normal.woff2", "source-serif-4-latin-opsz-italic.woff2"],
    files: ["idtrack-serif.woff2", "idtrack-serif-italic.woff2"],
    licence: "LICENSE-idtrack-serif.txt",
  },
  {
    family: "Inter",
    package: "@fontsource-variable/inter",
    folder: folderOf(import.meta.resolve("@fontsource-variable/inter/package.json")),
    from: ["inter-latin-wght-italic.woff2"],
    files: ["inter-italic-ascii.woff2"],
    licence: "LICENSE-inter.txt",
  },
] as const;

const digest = (paths: string[]) => {
  const hash = createHash("sha256");
  for (const path of paths) hash.update(readFileSync(path));
  return hash.digest("hex");
};

const record = () => ({
  about: "Written by scripts/fonts.ts: do not edit.",
  fonts: FONTS.map(({ family, package: name, folder, from, files, licence }) => ({
    family,
    package: name,
    source: digest([...from.map((file) => `${folder}/files/${file}`), `${folder}/LICENSE`, `${web}scripts/fonts.py`]),
    files: Object.fromEntries([...files, licence].map((file) => [file, digest([`${to}/${file}`])])),
  })),
});

if (process.argv.includes("--check")) {
  const kept = readFileSync(`${to}/made.json`, "utf8");
  if (kept !== `${JSON.stringify(record(), null, 2)}\n`) {
    console.error("src/fonts/ is not what the packages and scripts/fonts.py give (npm run fonts)");
    process.exit(1);
  }
  console.log("src/fonts/: current");
} else {
  const sources = FONTS.map(({ folder }) => `${folder}/files`);
  const made = spawnSync("uv", ["run", `${web}scripts/fonts.py`, ...sources, to], { stdio: "inherit" });
  if (made.status !== 0) process.exit(made.status ?? 1);
  for (const { folder, files, licence } of FONTS)
    writeFileSync(
      `${to}/${licence}`,
      fontText(fontCopyright(readFileSync(`${to}/${files[0]}`)), files[0], readFileSync(`${folder}/LICENSE`, "utf8")),
    );
  writeFileSync(`${to}/made.json`, `${JSON.stringify(record(), null, 2)}\n`);
  console.log(`wrote src/fonts/: ${FONTS.flatMap(({ files, licence }) => [...files, licence]).join(", ")}`);
}
