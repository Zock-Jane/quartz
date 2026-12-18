import { tables, v3Relations, type Collections } from "./graph"

type Row = Record<string, any>
export const coreFiles = [
  "domains.json",
  "nodes.jsonl",
  "entities.jsonl",
  "sources.jsonl",
  "edges.jsonl",
]
export const v3Files = [...coreFiles, "paths.json", "evolution.json"]
const entityTables = new Map<string, keyof Collections>([
  ["paper", "papers"],
  ["organization_or_team", "institutions"],
  ["research_result", "projects"],
  ["software_release", "projects"],
  ["repository", "projects"],
])
const edgeTypes = new Map(
  Object.entries({
    requires: "requires",
    recommended_before: "recommended",
    contrast: "compares_with",
    uses: "uses",
    extends: "extends",
  }),
)

for (const key of v3Relations) edgeTypes.set(key, key)

function parse(file: string, text: string, line = "") {
  try {
    return JSON.parse(text)
  } catch (err) {
    throw Error(file + line + " " + String(err))
  }
}

export function readV3(files: Map<string, string>) {
  for (const file of coreFiles) if (!files.has(file)) throw Error("缺少 " + file)
  function rows(file: string): Row[] {
    const text = files.get(file)
    if (text === undefined) return []
    if (file.endsWith(".jsonl"))
      return text.split(/\r?\n/).flatMap((line, i) => {
        if (!line.trim()) return []
        const obj = parse(file, line, ":" + (i + 1))
        if (!obj || typeof obj !== "object" || Array.isArray(obj))
          throw Error(file + ":" + (i + 1) + " 需要对象")
        const fields = file === "edges.jsonl" ? ["source", "target", "relation", "reason"] : ["id"]
        for (const k of fields)
          if (typeof obj[k] !== "string" || !obj[k].trim())
            throw Error(file + ":" + (i + 1) + " 缺少 " + k)
        return [obj]
      })
    const list = parse(file, text)
    if (!Array.isArray(list)) throw Error(file + " 需要数组")
    return list
  }
  const paths = files.has("paths.json") ? parse("paths.json", files.get("paths.json")!) : {}
  if (!paths || typeof paths !== "object" || Array.isArray(paths))
    throw Error("paths.json 需要对象")
  const data = Object.fromEntries(tables.map((k) => [k, [] as Row[]])) as Collections
  const groups: Record<string, Row[]> = {}
  const tasks = new Map<string, string[]>()
  for (const key of [
    "embodied",
    "training",
    "reading_sequences",
    "systems",
    "experiments",
    "training_example",
  ]) {
    const list = key === "training_example" && paths[key] ? [paths[key]] : (paths[key] ?? [])
    if (!Array.isArray(list) || list.some((p) => !Array.isArray(p?.nodes)))
      throw Error("paths.json 无效 " + key)
    groups[key] = list
    if (key === "embodied")
      for (const stage of list) {
        const id = stage.id ?? "task:" + stage.stage
        data.concepts.push({
          id,
          title: stage.stage,
          kind: "task",
          status: "pending",
          problem: stage.question,
          validation: stage.verification,
        })
        for (const n of stage.nodes) tasks.set(n, [...(tasks.get(n) ?? []), id])
      }
  }
  for (const d of rows("domains.json"))
    data.concepts.push({
      id: d.id,
      title: d.name,
      entry: d.entry,
      branches: d.branches,
      kind: "domain",
      status: "pending",
    })
  for (const n of rows("nodes.jsonl")) {
    if (
      !["concept", "method", "model_case", "dataset_case", "implementation_case"].includes(n.type)
    )
      throw Error("未知节点类型 " + n.id)
    for (const field of ["taskIds", "domainIds"])
      if (field in n && !Array.isArray(n[field])) throw Error(n.id + " " + field + " 需要数组")
    const { minutes: _minutes, ...item } = n
    data.concepts.push({
      ...item,
      title: n.name_zh || n.name_en,
      titleEn: n.name_en,
      failure: n.boundary,
      kind: n.kind ?? n.type,
      status: n.status ?? "pending",
      sourceIds: n.source_ids ?? [],
      domainIds: [...new Set([...(n.domain ? [n.domain] : []), ...(n.domainIds ?? [])])],
      taskIds: [...new Set([...(tasks.get(n.id) ?? []), ...(n.taskIds ?? [])])],
    })
  }
  for (const e of rows("entities.jsonl")) {
    const t = entityTables.get(e.kind)
    if (!t) throw Error("未知实体类型 " + e.id)
    data[t].push({
      ...e,
      title: e.title || e.name,
      status: e.status ?? "pending",
      publishedAt: e.date?.replaceAll("/", "-"),
      sourceIds: e.source_ids ?? [],
    })
  }
  for (const s of rows("sources.jsonl"))
    data.sources.push({
      ...s,
      title: s.title || s.symbol || s.url || s.id,
      status: s.status ?? "pending",
    })
  for (const r of rows("edges.jsonl")) {
    const type = edgeTypes.get(r.relation)
    if (!type) throw Error("未知关系 " + r.relation)
    data.relations.push({
      ...r,
      type,
      from: r.source,
      to: r.target,
      status: r.status ?? "pending",
      sourceIds: r.source_ids ?? [],
    })
  }
  return { ...data, v3: { paths: groups, evolution: rows("evolution.json") } }
}
