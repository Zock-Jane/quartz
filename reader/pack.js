import { unzipSync, zipSync, strToU8, strFromU8 } from "fflate"
import { parse } from "yaml"
import { coreFiles, v3Files, readV3 } from "../ai-map/v3.ts"
import { indexGraph } from "../ai-map/graph.ts"

const max = 512 * 1024 * 1024
const image = /\.(?:png|gif|jpe?g|webp|svg|avif)$/i
function included(path) {
  if (
    path.split("/").some((p) => p.startsWith(".") || /^(private|templates|progress|site)$/i.test(p))
  )
    return false
  return (
    path === "manifest.json" ||
    /^(README\.md|LICENSE(?:\.txt)?|LICENSES\/.+)$/i.test(path) ||
    (path.startsWith("content/") && (/\.md$/i.test(path) || image.test(path))) ||
    (path.startsWith("data/v3/") &&
      (v3Files.includes(path.slice(8)) ||
        /^data\/v3\/(?:README\.md|library-licenses\/.+|library-chapters\.jsonl|imports\.jsonl|audit\.json|SHA256SUMS)$/.test(
          path,
        )))
  )
}
function checkPath(path) {
  if (
    path.length > 1024 ||
    path.startsWith("/") ||
    /[\\:\x00-\x1f]/.test(path) ||
    path.split("/").some((p) => p === ".." || p === "." || p === "__proto__")
  )
    throw Error("文件路径无效，请检查压缩包目录。")
}
export async function loadFiles(input) {
  const files = new Map()
  let size = 0
  function reserve(path, bytes) {
    checkPath(path)
    size += bytes
    if (size > max || files.size >= 20000)
      throw Error("知识包展开后不能超过 512 MiB 或 20000 个文件。")
    if (files.has(path)) throw Error("重复文件名 · " + path)
    files.set(path, null)
  }
  if (Array.isArray(input)) {
    for (const f of input) {
      const name = f.webkitRelativePath.split("/").slice(1).join("/")
      if (!included(name)) continue
      reserve(name, f.size)
      files.set(name, new Uint8Array(await f.arrayBuffer()))
    }
  } else {
    if (input.size > max) throw Error("ZIP 超过 512 MiB。")
    const data = new Uint8Array(await input.arrayBuffer())
    let prefix
    let entries = 0
    try {
      // Only extract the selected V3 root, even if the ZIP also contains a generated site.
      unzipSync(data, {
        filter: (entry) => {
          if (++entries > 20000) throw Error("压缩包超过 20000 个条目。")
          const name = entry.name
          checkPath(name)
          if (/^(?:[^/]+\/)?data\/v3\/nodes\.jsonl$/.test(name)) {
            if (prefix !== undefined) throw Error("ZIP 中有多个知识库。")
            prefix = name.slice(0, -"data/v3/nodes.jsonl".length)
          }
          return false
        },
      })
      if (prefix === undefined)
        throw Error("未找到 data/v3/nodes.jsonl，请将知识库放在 ZIP 根目录或一层文件夹内。")
      const decoded = unzipSync(data, {
        filter: (entry) => {
          if (!entry.name.startsWith(prefix) || entry.name.endsWith("/")) return false
          const path = entry.name.slice(prefix.length)
          if (!included(path)) return false
          if (
            ![0, 8].includes(entry.compression) ||
            (entry.compression === 0 && entry.size !== entry.originalSize)
          )
            throw Error("ZIP 压缩方式或长度无效。")
          reserve(path, entry.originalSize)
          return true
        },
      })
      for (const [name, bytes] of Object.entries(decoded))
        files.set(name.slice(prefix.length), bytes)
    } catch (e) {
      throw Error("无法读取 ZIP · " + e.message)
    }
  }
  return files
}
function frontmatter(text) {
  const match = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text)
  if (!match && /^\uFEFF?---\r?\n/.test(text)) throw Error("找不到 YAML 结束标记")
  const data = match ? parse(match[1], { schema: "failsafe", maxAliasCount: 0 }) : {}
  return { data: data ?? {}, body: text.slice(match?.[0].length ?? 0) }
}
const cleanVersion = (s) => typeof s === "string" && /^\d+\.\d+\.\d+$/.test(s)
function newer(version) {
  const current = READER_VERSION.split(".").map(Number)
  for (const [i, num] of version.split(".").map(Number).entries())
    if (num !== current[i]) return num > current[i]
  return false
}
async function digest(bytes) {
  const sum = await crypto.subtle.digest("SHA-256", bytes)
  return Array.from(new Uint8Array(sum), (n) => n.toString(16).padStart(2, "0")).join("")
}
export async function openPack(files, name) {
  const json = files.get("manifest.json")
  let meta
  if (json) {
    try {
      meta = JSON.parse(strFromU8(json))
    } catch {
      throw Error("manifest.json 不是有效的 JSON。")
    }
    if (meta?.schemaVersion !== 3) throw Error("当前阅读器只支持 V3，请检查 schemaVersion。")
    if (
      !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(meta.id ?? "") ||
      typeof meta.id !== "string" ||
      typeof meta.name !== "string" ||
      !meta.name.trim() ||
      typeof meta.version !== "string" ||
      !meta.version.trim()
    )
      throw Error("manifest.json 需要有效的 id、name 和 version。")
    if ((meta.data ?? "data/v3") !== "data/v3" || (meta.content ?? "content") !== "content")
      throw Error("请使用 data/v3 和 content 目录。")
    if (
      meta.minReaderVersion != null &&
      (!cleanVersion(meta.minReaderVersion) || newer(meta.minReaderVersion))
    )
      throw Error("需要阅读器版本 " + meta.minReaderVersion + " 或更高。")
  }
  const tables = new Map()
  for (const file of v3Files) {
    const bytes = files.get("data/v3/" + file)
    if (bytes) tables.set(file, strFromU8(bytes))
    else if (coreFiles.includes(file)) throw Error("缺少 data/v3/" + file)
  }
  const sums = files.get("data/v3/SHA256SUMS")
  if (sums) {
    for (const line of strFromU8(sums).split(/\r?\n/)) {
      if (!line.trim()) continue
      const match = /^([a-f0-9]{64}) [ *](.+)$/i.exec(line)
      if (!match) throw Error("SHA256SUMS 格式无效。")
      const bytes = files.get("data/v3/" + match[2])
      if (!bytes) throw Error("摘要清单引用了缺失文件 · " + match[2])
      if ((await digest(bytes)) !== match[1].toLowerCase())
        throw Error("摘要与文件不一致 · " + match[2] + "，请检查来源并更新 SHA256SUMS。")
    }
  }
  const data = readV3(tables)
  const docs = new Map(),
    articles = []
  for (const [path, bytes] of files) {
    if (!path.startsWith("content/") || !path.toLowerCase().endsWith(".md")) continue
    try {
      const { data: head, body } = frontmatter(strFromU8(bytes))
      if (
        ["draft", "unlisted", "encrypted", "private"].some(
          (k) => head[k] != null && !/^(?:false|0|no)$/i.test(String(head[k])),
        )
      ) {
        files.delete(path)
        continue
      }
      const slug = path.slice(8, -3)
      if (docs.has(slug)) throw Error("正文路径重复")
      const item = {
        slug,
        title: String(head.title || slug.split("/").pop()),
        ids: head.knowledgeIds ?? [],
      }
      if (!Array.isArray(item.ids)) throw Error("knowledgeIds 必须是数组")
      docs.set(slug, { ...item, body })
      if (item.ids.length) articles.push(item)
    } catch (e) {
      throw Error(path + " · " + e.message)
    }
  }
  if (!articles.length) throw Error("没有可读文章，请检查 content/ 和 Markdown 的 knowledgeIds。")
  articles.sort((a, b) => a.slug.localeCompare(b.slug, "en"))
  const graph = indexGraph(data, articles)
  if (!meta) {
    const id =
      "local-" + (await digest(strToU8(name + "\n" + tables.get("domains.json")))).slice(0, 24)
    meta = {
      id,
      name,
      version: "local",
      schemaVersion: 3,
      minReaderVersion: READER_VERSION,
      content: "content",
      data: "data/v3",
    }
    files.set("manifest.json", strToU8(JSON.stringify(meta, null, 2)))
  }
  return { files, meta, docs, graph, count: articles.length }
}
export function exportZip(files) {
  return zipSync(Object.fromEntries(files), { level: 1 })
}
