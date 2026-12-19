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
const kinds = [
  "domain",
  "task",
  "concept",
  "algorithm",
  "training",
  "math",
  "engineering",
  "architecture",
  "benchmark",
  "dataset",
]
export const v3Relations = [
  "applied_to",
  "evaluated_by",
  "variant_of",
  "illustrated_by",
  "documented_by",
  "project",
  "associated_with",
  "implemented_in",
  "reference",
]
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

function validateDiagram(graph: Row, label: string, nodes: Map<string, Row>) {
  check(
    Array.isArray(graph?.nodes) && Array.isArray(graph.edges),
    label + " 需要 nodes、edges 数组",
  )
  const parts = new Map<string, Row>()
  for (const part of graph.nodes) {
    check(text(part?.key) && !parts.has(part.key), label + " 模块标识重复或缺失 " + part?.key)
    check(
      part.refId !== undefined ? nodes.has(part.refId) : text(part.label),
      label + " 模块引用或名称无效 " + part.key,
    )
    for (const k of ["inputs", "outputs"])
      if (k in part)
        check(Array.isArray(part[k]) && part[k].every(text), label + " 端口无效 " + part.key)
    parts.set(part.key, part)
  }
  for (const part of parts.values()) {
    const chain = new Set<string>()
    let parent = part.parentKey
    while (parent != null) {
      check(parts.has(parent) && !chain.has(parent), label + " 父级不存在或成环 " + parent)
      chain.add(parent)
      parent = parts.get(parent)!.parentKey
    }
  }
  for (const e of graph.edges) {
    check(
      parts.has(e?.from) &&
        parts.has(e.to) &&
        ["data", "gradient", "control", "update"].includes(e.type),
      label + " 局部连接无效 " + e?.from + " → " + e?.to,
    )
    if ("fromPort" in e)
      check(parts.get(e.from)!.outputs?.includes(e.fromPort), label + " 输出端口无效 " + e.fromPort)
    if ("toPort" in e)
      check(parts.get(e.to)!.inputs?.includes(e.toPort), label + " 输入端口无效 " + e.toPort)
  }
}

export function indexArticles(nodes: Map<string, Row>, articles: Article[]) {
  const pages = new Map<string, Article[]>()
  for (const article of articles) {
    check(Array.isArray(article.ids), article.slug + " knowledgeIds 需要数组")
    for (const id of new Set(article.ids)) {
      check(nodes.has(id), article.slug + " 未知 knowledgeId " + id)
      const list = pages.get(id) ?? []
      list.push(article)
      pages.set(id, list)
    }
  }
  return pages
}

const fold = (text: string) =>
  String(text ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .trim()
const compact = (text: string) => text.replace(/[\s‐‑–-]+/gu, "")

export function mapQuery(input: string) {
  const text = fold(input)
  const key = compact(text)
  const terms = text.split(/\s+/)
  function matches(value: string) {
    const field = fold(value)
    if (field.includes(text)) return true
    if (!key) return false
    if (terms.length > 1 && terms.every((term) => field.includes(term))) return true
    return field.split(/\s+/).some((word) => compact(word).includes(key))
  }
  function exact(id: string, node: Row) {
    return [id, node.title, node.titleEn, ...(node.aliases ?? [])].some(
      (value) => value && (key ? compact(fold(value)) === key : fold(value) === text),
    )
  }
  return { text, matches, exact }
}

export function indexGraph(
  data: Collections & { v3?: { paths: Record<string, Row[]>; evolution: Row[] } },
  articles: Article[] = [],
) {
  const { v3 } = data
  const nodes = new Map<string, Row>()
  const outgoing = new Map<string, Row[]>()
  const incoming = new Map<string, Row[]>()
  const groups = new Map<string, string[]>()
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
      if (table === "concepts")
        check(
          kinds.includes(n.kind) ||
            (v3 &&
              ["method", "model_case", "dataset_case", "implementation_case"].includes(n.kind)),
          id + " 概念类型无效",
        )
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
        (s?.table === "sources" || (v3 && s?.table === "papers")) &&
          (row.status !== "verified" || s.status === "verified"),
        id + " 来源失效 " + key,
      )
    }
  }
  if (v3) {
    check(
      Array.isArray(v3.evolution) && v3.paths && Object.values(v3.paths).every(Array.isArray),
      "V3 路径或时间线格式无效",
    )
    for (const [key, list] of Object.entries(v3.paths))
      for (const group of list)
        check(
          Array.isArray(group.nodes) && group.nodes.every((id: string) => nodes.has(id)),
          key + " 未知路径节点",
        )
    for (const item of v3.evolution)
      check(
        nodes.get(item.work)?.kind === "research_result" &&
          nodes.get(item.paper)?.table === "papers" &&
          nodes.has(item.node) &&
          (item.date == null || text(item.date)),
        "演进引用无效 " + item.work,
      )
  }
  for (const [id, n] of nodes) {
    for (const key of ["structure", "workflow"])
      if (key in n) validateDiagram(n[key], id + "." + key, nodes)
    if (v3 && n.publishedAt != null) check(text(n.publishedAt), id + " 发表日期无效")
    if (v3 && n.entry)
      check(Array.isArray(n.entry) && n.entry.every((x: string) => nodes.has(x)), id + " 入口无效")
    if (v3 && n.quiz?.options)
      check(
        Array.isArray(n.quiz.options) &&
          n.quiz.options.includes(n.quiz.answer) &&
          n.quiz.options.every((x: string) => nodes.has(x)),
        id + " 题目选项无效",
      )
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
  const rawOut = new Map<string, Row[]>(),
    rawIn = new Map<string, Row[]>()
  for (const edge of data.relations) {
    check(
      edge && nodes.has(edge.from) && nodes.has(edge.to),
      "悬空边 " + edge?.from + " → " + edge?.to,
    )
    const label = edge.from + " → " + edge.to
    validate(edge, label)
    check(
      (relations.includes(edge.type) || (v3 && v3Relations.includes(edge.type))) &&
        text(edge.reason),
      label + " 关系类型或理由无效",
    )
    for (const k of ["level", "requiredLevel"])
      if (k in edge) check(level(edge[k]), label + " 等级无效")
    evidence(edge, label)
    if (v3) {
      append(rawOut, edge.from, edge)
      append(rawIn, edge.to, edge)
    }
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
  const pages = indexArticles(nodes, articles)
  const closure = buildClosure(outgoing)
  let original: typeof closure | undefined
  function originalClosure(ids: string[], depth: number) {
    original ??= buildClosure(rawOut)
    return original(ids, depth)
  }
  return {
    nodes,
    outgoing,
    incoming,
    groups,
    pages,
    search,
    closure,
    edgeCount: edges.size,
    rawOut,
    rawIn,
    v3,
    originalClosure,
  }
  function buildClosure(links: Map<string, Row[]>) {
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
        for (const e of links.get(id) ?? [])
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
        for (const e of links.get(id) ?? []) {
          const need = e.requiredLevel ?? 1
          if (e.type === "requires" && (e.level ?? 1) <= wanted && (levels.get(e.to) ?? 0) < need) {
            levels.set(e.to, need)
            parent.set(e.to, id)
          }
        }
      }
      return { levels, parent, ids: order.filter((id) => levels.has(id)) }
    }
    return closure
  }
}
