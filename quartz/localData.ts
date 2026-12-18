import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import type { Argv } from "./util/ctx"
import { coreFiles, v3Files } from "../ai-map/v3"
import { tables } from "../ai-map/graph"

export const siteMarker = ".quartz-local-site"
const signature = "Quartz local generated site v1\n"
const configured = process.env.QUARTZ_DATA_DIR
const root = path.resolve(configured ?? path.join(os.homedir(), "Documents/personal/quartz-data"))
export const dataFiles = tables.map((table) => path.join(root, "data", table + ".json"))

const v3Root = path.join(root, "data", "v3")
export const v3Inputs = v3Files.map((f) => path.join(v3Root, f))
export const hasV3 = () => fs.existsSync(v3Root)

function inspect(dir: string) {
  const stat = fs.lstatSync(dir, { throwIfNoEntry: false })
  if (stat?.isSymbolicLink() || (stat && !stat.isDirectory())) {
    throw new Error("需要真实目录，不能是文件或软链接：" + dir)
  }
  if (
    fs.lstatSync(path.join(dir, ".git"), { throwIfNoEntry: false }) ||
    (fs.existsSync(path.join(dir, "HEAD")) && fs.existsSync(path.join(dir, "objects")))
  ) {
    throw new Error("知识数据和站点必须位于 Git 仓库之外：" + dir)
  }
  return !!stat
}

function checkTree(dir: string) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true, recursive: true })) {
    if (
      entry.isSymbolicLink() ||
      entry.name === ".git" ||
      (!entry.isDirectory() && !entry.isFile())
    ) {
      throw new Error(
        "私有目录中不能含链接、特殊文件或 Git 仓库：" + path.join(entry.parentPath, entry.name),
      )
    }
  }
}

// Validate both initial and incremental builds before Quartz can clear or write any output.
export function prepareLocalData(argv: Argv, initial: boolean) {
  if (configured !== undefined && !path.isAbsolute(configured))
    throw new Error("QUARTZ_DATA_DIR 需要绝对路径")
  const content = path.join(root, "content"),
    site = path.join(root, "site")
  if (path.resolve(argv.directory) !== content || path.resolve(argv.output) !== site) {
    throw new Error("请用 QUARTZ_DATA_DIR 选择完整数据根目录，不能单独重定向正文或站点")
  }
  for (let dir = root; ; dir = path.dirname(dir)) {
    inspect(dir)
    if (path.dirname(dir) === dir) break
  }
  const data = path.join(root, "data"),
    progress = path.join(root, "progress")
  if (!fs.existsSync(root) && configured === undefined && initial) {
    fs.mkdirSync(root, { recursive: true, mode: 0o700 })
    for (const dir of [data, content, progress]) fs.mkdirSync(dir, { mode: 0o700 })
    for (const file of dataFiles) fs.writeFileSync(file, "[]\n", { flag: "wx", mode: 0o600 })
  }
  if (!inspect(data) || !inspect(content))
    throw new Error("数据根目录缺少 data/ 或 content/：" + root)
  inspect(progress)
  checkTree(content)
  checkTree(data)
  const v3 = inspect(v3Root)
  if (v3) {
    for (const f of coreFiles)
      if (!fs.lstatSync(path.join(v3Root, f), { throwIfNoEntry: false })?.isFile())
        throw Error("缺少 V3 文件 " + f)
  }
  for (const file of dataFiles) {
    if (v3) {
      if (!fs.existsSync(file)) continue
      const rows = JSON.parse(fs.readFileSync(file, "utf8"))
      if (!Array.isArray(rows) || rows.length) throw Error("V3 与旧表冲突 " + file)
      continue
    }
    if (!fs.lstatSync(file, { throwIfNoEntry: false })?.isFile())
      throw new Error("缺少数据表：" + file)
  }
  if (!inspect(site)) fs.mkdirSync(site, { mode: 0o700 })
  checkTree(site)
  const marker = path.join(site, siteMarker)
  if (fs.readdirSync(site).length === 0) fs.writeFileSync(marker, signature, { flag: "wx" })
  if (!fs.existsSync(marker) || fs.readFileSync(marker, "utf8") !== signature) {
    throw new Error("拒绝清理未标记的非空目录：" + site)
  }
}
