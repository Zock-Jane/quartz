import fs from "node:fs/promises"
import path from "node:path"
import { build } from "esbuild"
import { indexGraph, tables, type Collections, type Article } from "../ai-map/graph"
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
  "ai-map/map/page.html",
  "ai-map/map/app.js",
]

export async function writeMap(ctx: BuildCtx, content: ProcessedContent[]) {
  const reserved = ["map.html", "static/knowledgeIndex.json"]
  for (const slug of [
    ...ctx.allSlugs,
    ...ctx.allFiles,
    ...ctx.virtualPages.map((p) => p[1].data.slug),
  ]) {
    if (slug === "map" || reserved.includes(String(slug)))
      throw new Error("知识地图输出路径冲突 " + slug)
  }
  const articles: Article[] = []
  for (const [, file] of content) {
    const d = file.data
    if (d.unlisted || d.encrypted || !d.slug || d.frontmatter?.knowledgeIds === undefined) continue
    articles.push({
      slug: d.slug,
      title: String(d.frontmatter.title ?? d.slug),
      ids: d.frontmatter.knowledgeIds as string[],
    })
  }
  const data = await loadMapData()
  const graph = indexGraph(data, articles)
  const json = JSON.stringify({ data, articles, search: Object.fromEntries(graph.search) })
  const bundle = await build({
    entryPoints: ["ai-map/map/app.js"],
    write: false,
    bundle: true,
    minify: true,
    platform: "browser",
  })
  const page = (await fs.readFile("ai-map/map/page.html", "utf8"))
    .replace("<!--DATA-->", () => json.replaceAll("<", "\\u003c"))
    .replace("<!--APP-->", () => bundle.outputFiles[0].text)
  const output = ctx.argv.output
  await fs.mkdir(path.join(output, "static"), { recursive: true })
  await fs.writeFile(path.join(output, reserved[1]), json)
  await fs.writeFile(path.join(output, reserved[0]), page)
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
