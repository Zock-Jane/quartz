import { build } from "esbuild"
import { readFile, writeFile, mkdir } from "node:fs/promises"
import { createHash } from "node:crypto"
import { zipSync, strToU8 } from "fflate"
import { fileURLToPath } from "node:url"

process.chdir(fileURLToPath(new URL(".", import.meta.url)))
const read = (file) => readFile(file, "utf8")
const { version } = JSON.parse(await read("package.json"))
const demo = JSON.parse(await read("example.json"))
const zip = zipSync(
  Object.fromEntries(
    Object.entries(demo).map(([key, value]) => [
      key,
      strToU8(typeof value === "string" ? value : JSON.stringify(value)),
    ]),
  ),
  { mtime: new Date(2024, 0, 1) },
)
const result = await build({
  stdin: {
    contents: 'import "./library.js"; import "../ai-map/map/app.js"',
    resolveDir: process.cwd(),
  },
  tsconfigRaw: {},
  write: false,
  bundle: true,
  format: "esm",
  minify: true,
  platform: "browser",
  define: {
    READER_VERSION: JSON.stringify(version),
    EXAMPLE_ZIP: JSON.stringify(Buffer.from(zip).toString("base64")),
  },
})
const script = result.outputFiles[0].text
if (/<\/script/i.test(script)) throw Error("Unexpected HTML script delimiter")
const hash = createHash("sha256").update(script).digest("base64")
const licenses = [await read("../LICENSE.txt")]
for (const name of ["marked", "yaml", "fflate", "katex"])
  licenses.push(
    name +
      "\n" +
      (await read("node_modules/" + name + (name === "marked" ? "/LICENSE.md" : "/LICENSE"))),
  )
const layout = await read("home.html")
const page = (await read("../ai-map/map/page.html"))
  .replace(
    '<meta charset="utf-8" />',
    (m) =>
      m +
      "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'sha256-" +
      hash +
      "'; style-src 'unsafe-inline'; img-src blob: data:; base-uri 'none'; form-action 'none'\">",
  )
  .replace("<title>知识地图 · Quartz</title>", "<title>Quartz Reader · 本地书库</title>")
  .replace("</style>", () => "</style>\n" + layout.split("<!--HOME-->")[0])
  .replace("<body>", () => '<body class="choosing">' + layout.split("<!--HOME-->")[1])
  .replace("<!--LICENSES-->", () =>
    licenses.join("\n\n").replaceAll("&", "&amp;").replaceAll("<", "&lt;"),
  )
  .replace("<!--BODIES-->", "")
  .replace("<!--DATA-->", '{"portable":true}')
  .replace(
    /<script type="module">\s*<!--APP-->\s*<\/script>/,
    () => '<script type="module">' + script + "</script>",
  )
await mkdir("dist", { recursive: true })
await writeFile("dist/Quartz-Reader.html", page)
await writeFile("dist/Example.zip", zip)
const filename = "Quartz-Reader-v" + version + ".zip"
const release = zipSync(
  {
    "Quartz-Reader.html": strToU8(page),
    "Example.zip": zip,
    "README.md": strToU8(await read("README.md")),
  },
  { mtime: new Date(2024, 0, 1) },
)
await writeFile("dist/" + filename, release)
await writeFile(
  "dist/SHA256SUMS",
  createHash("sha256").update(release).digest("hex") + "  " + filename + "\n",
)
console.log("dist/" + filename)
