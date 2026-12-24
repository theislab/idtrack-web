// Every text file of the build compressed once with Brotli and with gzip, each at its strongest, beside it (`<file>.br`,
// `<file>.gz`), for the server to send to a browser that accepts it (api/idtrack_web_api/frontend.py). Brotli gives
// 10 to 15 % fewer bytes than gzip on the page's scripts and styles; made here, at build time, their cost is paid once
// and not at each start of the server. A form that would not be smaller, or of a file under 512 bytes, is not written.
//
//   node scripts/compress.ts            after `vite build` (npm run build runs it)
import { readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";

/** The suffixes the server sends compressed (api/idtrack_web_api/frontend.py, COMPRESSED_SUFFIXES), source maps aside. */
const TEXT = new Set([".html", ".js", ".mjs", ".css", ".svg", ".json", ".txt", ".xml", ".webmanifest", ".ico"]);
const SMALLEST = 512;
/** The files only the server reads: the page (sent with the server's answers in) and the frames it is made with. */
const SERVERS = new Set(["index.html", "frames.json"]);

const dist = fileURLToPath(new URL("../dist", import.meta.url));
let files = 0;
let before = 0;
const after = { br: 0, gz: 0 };
const walk = (folder: string): void => {
  for (const name of readdirSync(folder)) {
    const path = join(folder, name);
    if (statSync(path).isDirectory()) {
      walk(path);
      continue;
    }
    if (name.endsWith(".br") || name.endsWith(".gz")) {
      rmSync(path); // of an earlier build in the same folder: made again below where it is still wanted
      continue;
    }
    if (!TEXT.has(extname(name)) || SERVERS.has(name)) continue;
    const data = readFileSync(path);
    if (data.length < SMALLEST) continue;
    const forms = {
      br: brotliCompressSync(data, {
        params: {
          [constants.BROTLI_PARAM_QUALITY]: constants.BROTLI_MAX_QUALITY,
          [constants.BROTLI_PARAM_SIZE_HINT]: data.length,
        },
      }),
      gz: gzipSync(data, { level: 9 }),
    };
    if (forms.br.length >= data.length || forms.gz.length >= data.length) continue;
    files += 1;
    before += data.length;
    for (const suffix of ["br", "gz"] as const) {
      writeFileSync(`${path}.${suffix}`, forms[suffix]);
      after[suffix] += forms[suffix].length;
    }
  }
};
walk(dist);
const kilobytes = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`;
console.log(
  `compressed ${String(files)} files: ${kilobytes(before)} as ${kilobytes(after.br)} (Brotli) and ${kilobytes(after.gz)} (gzip)`,
);
