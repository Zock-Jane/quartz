import fs from "node:fs/promises"
import path from "node:path"
import { toHtml } from "hast-util-to-html"
import { build } from "esbuild"
import { indexArticles, indexGraph, tables, type Collections, type Article } from "../ai-map/graph"
import type { BuildCtx } from "./util/ctx"
import type { ProcessedContent } from "./plugins/vfile"

import { readV3 } from "../ai-map/v3"
import { dataFiles, v3Inputs, hasV3 } from "./localData"

export const mapInputs = [
  ...dataFiles,
  ...v3Inputs,
  "ai-map/graph.ts",
  "ai-map/v3.ts",
  "ai-map/map/views.js",
  "ai-map/map/explore.js",
  "ai-map/map/attention.js",
  "ai-map/map/reader.js",
  "ai-map/map/page.html",
  "ai-map/map/app.js",
]

const reserved = ["map.html", "static/knowledgeIndex.json", "static/mapArticles.json"]
const dataPaths = new Set([...dataFiles, ...v3Inputs].map((file) => path.resolve(file)))
type Preview = {
  frontend: string
  nodes: ReturnType<typeof indexGraph>["nodes"]
  articles: Article[]
  version: string
}
const previews = new WeakMap<BuildCtx, Preview>()

export async function writeMap(
  ctx: BuildCtx,
  content: ProcessedContent[],
  changes = new Set<string>(),
) {
  for (const slug of [
    ...ctx.allSlugs,
    ...ctx.allFiles,
    ...ctx.virtualPages.map((p) => p[1].data.slug),
  ]) {
    if (slug === "map" || reserved.includes(String(slug)))
      throw new Error("知识地图输出路径冲突 " + slug)
  }
  const output = ctx.argv.output
  const live = ctx.argv.serve
  const previous = live ? previews.get(ctx) : undefined
  const changed = [...changes]
  const frontend = !previous || changed.some((file) => !dataPaths.has(file))
  const refreshData = !previous || changed.some((file) => dataPaths.has(file))
  const articles: Article[] = []
  const bodies: string[] = []
  let metadataChanged = false
  for (const [tree, file] of content) {
    const d = file.data
    const ids = d.frontmatter?.knowledgeIds as string[] | undefined
    if (d.unlisted || d.encrypted || !d.slug || ids === undefined) continue
    if (!live) {
      const body = JSON.stringify(toHtml(tree, { allowDangerousHtml: true })).replaceAll(
        "<",
        "\\u003c",
      )
      bodies.push(
        '<script type="application/json" id="body-' +
          encodeURIComponent(d.slug) +
          '">' +
          body +
          "</script>",
      )
    }
    const title = String(d.frontmatter?.title ?? d.slug)
    const old = previous?.articles[articles.length]
    if (
      old &&
      old.slug === d.slug &&
      old.title === title &&
      Array.isArray(ids) &&
      ids.length === old.ids.length &&
      ids.every((id, i) => id === old.ids[i])
    ) {
      articles.push(old)
    } else {
      articles.push({ slug: d.slug, title, ids })
      metadataChanged = true
    }
  }
  if (
    previous &&
    !frontend &&
    !refreshData &&
    !metadataChanged &&
    articles.length === previous.articles.length
  )
    return "content"
  await fs.mkdir(path.join(output, "static"), { recursive: true })
  let nodes = previous?.nodes
  let version = previous?.version
  let json = ""
  if (refreshData) {
    const data = await loadMapData()
    const graph = indexGraph(data, articles)
    nodes = graph.nodes
    version = ctx.buildId
    json = JSON.stringify({
      data,
      articles: live ? undefined : articles,
      search: Object.fromEntries(graph.search),
    })
  } else if (nodes) indexArticles(nodes, articles)
  if (!nodes || !version) throw Error("地图索引尚未初始化")
  if (frontend) {
    const page = await mapPage(
      live ? JSON.stringify({ wsPort: ctx.argv.wsPort, frontend: ctx.buildId }) : json,
      bodies,
    )
    await fs.writeFile(path.join(output, reserved[0]), page)
  }
  if (refreshData) await fs.writeFile(path.join(output, reserved[1]), json)
  if (live) {
    const manifest = {
      version,
      articles,
      frontend: !previous || frontend ? ctx.buildId : previous.frontend,
    }
    await fs.writeFile(path.join(output, reserved[2]), JSON.stringify(manifest))
    previews.set(ctx, { nodes, ...manifest })
  }
  return "rebuild"
}

async function mapPage(json: string, bodies: string[]) {
  const bundle = await build({
    entryPoints: ["ai-map/map/app.js"],
    write: false,
    bundle: true,
    format: "esm",
    minify: true,
    platform: "browser",
  })
  return (await fs.readFile("ai-map/map/page.html", "utf8"))
    .replace("<!--BODIES-->", () => bodies.join(""))
    .replace("<!--DATA-->", () => json.replaceAll("<", "\\u003c"))
    .replace("<!--APP-->", () => bundle.outputFiles[0].text)
}

async function loadMapData() {
  if (hasV3()) {
    const files = new Map<string, string>()
    for (const f of v3Inputs) {
      try {
        files.set(path.basename(f), await fs.readFile(f, "utf8"))
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err
      }
    }
    return readV3(files)
  }
  const data = {} as Collections
  for (const [i, table] of tables.entries()) {
    const name = dataFiles[i]
    try {
      data[table] = JSON.parse(await fs.readFile(name, "utf8"))
    } catch (err) {
      throw new Error(name + ": " + String(err))
    }
  }
  return data
}
