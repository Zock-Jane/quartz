export const tables = [
  "concepts",
  "models",
  "papers",
  "institutions",
  "projects",
  "sources",
  "relations",
] as const
type Row = Record<string, any>
export type Collections = Record<(typeof tables)[number], Row[]>
export type Article = { slug: string; title: string; ids: string[] }
const kinds = ["domain", "task", "concept", "algorithm", "training", "math", "engineering"]
const relations = [
  "requires",
  "recommended",
  "uses",
  "compares_with",
  "extends",
  "proposes",
  "implements",
  "evaluated_on",
]
function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}
function text(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== ""
}
function level(n: unknown) {
  return Number.isInteger(n) && Number(n) >= 1 && Number(n) <= 5
}
function validate(row: Row, label: string) {
  check(row && ["pending", "stub", "verified"].includes(row.status), label + " 核验状态无效")
  for (const key of ["aliases", "sourceIds", "domainIds", "taskIds", "institutionIds"]) {
    if (key in row) check(Array.isArray(row[key]) && row[key].every(text), label + " 无效 " + key)
  }
  if (row.status === "verified") {
    const d = row.verifiedAt
    check(
      text(d) &&
        /^\d{4}-\d{2}-\d{2}$/.test(d) &&
        !isNaN(Date.parse(d)) &&
        new Date(d).toISOString().slice(0, 10) === d,
      label + " 缺少有效核验日期",
    )
  }
}

export function indexGraph(data: Collections, articles: Article[] = []) {
  const nodes = new Map<string, Row>()
  const outgoing = new Map<string, Row[]>()
  const incoming = new Map<string, Row[]>()
  const groups = new Map<string, string[]>()
  const pages = new Map<string, Article[]>()
  const search = new Map<string, string>()
  function append<T>(map: Map<string, T[]>, id: string, item: T) {
    if (!map.has(id)) map.set(id, [])
    map.get(id)!.push(item)
  }
  for (const table of tables) {
    check(Array.isArray(data?.[table]), table + " 需要数组")
    if (table === "relations") continue
    for (const [i, n] of data[table].entries()) {
      const label = table + "[" + i + "]"
      check(text(n?.id) && text(n.title), label + " 缺少 ID 或名称")
      const id = n.id
      check(!nodes.has(id), "重复 ID " + id)
      validate(n, id)
      if (table === "concepts") check(kinds.includes(n.kind), id + " 概念类型无效")
      if ("quiz" in n)
        check(text(n.quiz?.question) && text(n.quiz?.answer), id + " 自测缺少问题或答案")
      if ("learning" in n) {
        check(Array.isArray(n.learning), id + " learning 需要数组")
        const seen = new Set<number>()
        for (const item of n.learning) {
          check(level(item?.level) && !seen.has(item.level), id + " 学习等级无效或重复")
          seen.add(item.level)
          check(
            item.minutes == null || (Number.isFinite(item.minutes) && item.minutes > 0),
            id + " 时间估算无效",
          )
        }
      }
      if (table === "sources" && n.status === "verified")
        check(
          text(n.url) && /^https?:\/\//i.test(n.url) && URL.canParse(n.url) && text(n.locator),
          id + " 来源缺少地址或定位",
        )
      nodes.set(id, { ...n, table })
      search.set(
        id,
        [id, n.title, n.titleEn, ...(n.aliases ?? [])].join(" ").normalize("NFKC").toLowerCase(),
      )
    }
  }
  function evidence(row: Row, id: string) {
    if (row.status === "verified") check(row.sourceIds?.length, id + " 缺少来源")
    for (const key of row.sourceIds ?? []) {
      const s = nodes.get(key)
      check(
        s?.table === "sources" && (row.status !== "verified" || s.status === "verified"),
        id + " 来源失效 " + key,
      )
    }
  }
  for (const [id, n] of nodes) {
    if (n.table !== "sources") evidence(n, id)
    for (const kind of ["domain", "task"]) {
      for (const group of n[kind + "Ids"] ?? []) {
        check(
          nodes.get(group)?.table === "concepts" && nodes.get(group)?.kind === kind && group !== id,
          id + " 分组无效 " + group,
        )
        append(groups, group, id)
      }
    }
    for (const author of [n, ...(Array.isArray(n.authors) ? n.authors : [])]) {
      for (const key of author?.institutionIds ?? [])
        check(nodes.get(key)?.table === "institutions", id + " 机构无效 " + key)
    }
  }
  const edges = new Map<string, Row>()
  for (const edge of data.relations) {
    check(
      edge && nodes.has(edge.from) && nodes.has(edge.to),
      "悬空边 " + edge?.from + " → " + edge?.to,
    )
    const label = edge.from + " → " + edge.to
    validate(edge, label)
    check(relations.includes(edge.type) && text(edge.reason), label + " 关系类型或理由无效")
    for (const k of ["level", "requiredLevel"])
      if (k in edge) check(level(edge[k]), label + " 等级无效")
    evidence(edge, label)
    if (edge.status !== "verified") continue
    const pair = [edge.from, edge.to]
    if (edge.type === "compares_with") pair.sort()
    const key = JSON.stringify([...pair, edge.type, edge.level ?? 1, edge.requiredLevel ?? 1])
    const prev = edges.get(key)
    if (prev) {
      prev.sourceIds = [...new Set([...prev.sourceIds, ...edge.sourceIds])]
      if (prev.reason !== edge.reason) prev.reason += " / " + edge.reason
    } else edges.set(key, { ...edge })
  }
  for (const edge of edges.values()) {
    append(outgoing, edge.from, edge)
    append(incoming, edge.to, edge)
  }
  for (const article of articles) {
    check(Array.isArray(article.ids), article.slug + " knowledgeIds 需要数组")
    for (const id of new Set(article.ids)) {
      check(nodes.has(id), article.slug + " 未知 knowledgeId " + id)
      append(pages, id, article)
    }
  }
  // Iterative postorder also handles chains deeper than the browser call stack.
  const order: string[] = []
  const done = new Set<string>()
  const path = new Set<string>()
  for (const root of nodes.keys()) {
    const stack = [{ id: root, exit: false }]
    while (stack.length) {
      const { id, exit } = stack.pop()!
      if (done.has(id)) continue
      if (exit) {
        path.delete(id)
        done.add(id)
        order.push(id)
        continue
      }
      if (path.has(id)) {
        const cycle = [...path]
        throw new Error("必修环 " + cycle.slice(cycle.indexOf(id)).concat(id).join(" → "))
      }
      path.add(id)
      stack.push({ id, exit: true })
      for (const e of outgoing.get(id) ?? [])
        if (e.type === "requires") stack.push({ id: e.to, exit: false })
    }
  }
  function closure(roots: string[], depth: number) {
    const levels = new Map(roots.map((id) => [id, depth]))
    const parent = new Map<string, string>()
    for (let i = order.length - 1; i >= 0; i--) {
      const id = order[i],
        wanted = levels.get(id)
      if (!wanted) continue
      for (const e of outgoing.get(id) ?? []) {
        const need = e.requiredLevel ?? 1
        if (e.type === "requires" && (e.level ?? 1) <= wanted && (levels.get(e.to) ?? 0) < need) {
          levels.set(e.to, need)
          parent.set(e.to, id)
        }
      }
    }
    return { levels, parent, ids: order.filter((id) => levels.has(id)) }
  }
  return { nodes, outgoing, incoming, groups, pages, search, closure, edgeCount: edges.size }
}
