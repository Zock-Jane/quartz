import { mapQuery } from "../graph.ts"

// Traverse in either direction, preserving the original orientation and evidence.
const meanings = {
  requires: "需要先理解",
  recommended: "建议先读",
  uses: "使用",
  extends: "扩展自",
  compares_with: "对照",
  variant_of: "变体源自",
  applied_to: "用于",
  evaluated_by: "由其评估",
}
const contextual = new Set(["compares_with", "recommended"])
function neighbours(id, ctx, technical = ctx.state.relations === "technical") {
  const groups = new Map()
  for (const edge of [...ctx.out(id), ...ctx.incoming(id)]) {
    const other = edge.from === id ? edge.to : edge.from
    if (!ctx.isLesson(other) || other === id) continue
    if (technical && contextual.has(edge.type)) continue
    if (!groups.has(other)) groups.set(other, [])
    const edges = groups.get(other)
    if (
      !edges.some(
        (e) =>
          e.type === edge.type &&
          e.reason === edge.reason &&
          (edge.type === "compares_with" || e.from === edge.from),
      )
    )
      edges.push(edge)
  }
  return groups
}

function route(start, end, ctx, technical) {
  const queue = [start],
    previous = new Map([[start, null]])
  for (let i = 0; i < queue.length; i++) {
    const here = queue[i]
    for (const [next, edges] of neighbours(here, ctx, technical)) {
      if (previous.has(next)) continue
      previous.set(next, { from: here, to: next, edges })
      if (next === end) {
        const steps = []
        for (let step = previous.get(end); step; step = previous.get(step.from)) steps.push(step)
        return steps.reverse()
      }
      queue.push(next)
    }
  }
  return []
}

export function connections(ctx) {
  const {
    state: s,
    graph,
    node,
    name,
    el,
    button,
    select,
    canvas,
    filters,
    jump,
    labels,
    readNode,
    isLesson,
    legend,
  } = ctx
  const lessons = [...graph.nodes.keys()]
    .filter(isLesson)
    .sort((a, b) => name(a).localeCompare(name(b), "zh"))
  const start = isLesson(s.id) ? s.id : ""
  const title = (id) =>
    [name(id), node(id).titleEn].filter((x, i) => x && (!i || x !== name(id))).join(" · ")
  const root = el("section", null, "connections")
  canvas.append(root)
  function centre(id) {
    jump({ view: 6, id, end: "", near: "", startTop: true })
  }
  function go(end) {
    jump({ view: 6, end, near: "", startTop: true })
  }
  if (!lessons.length) {
    root.append(el("h2", "没有可用的学习节点"))
    return
  }
  const picker = select(
    "选择中心概念",
    [["", "选择中心概念"], ...lessons.map((id) => [id, title(id)])],
    start,
    (id) => id && centre(id),
  )
  filters.append(picker)
  if (!start) {
    root.append(
      el("small", "关系探索"),
      el("h2", "从哪个概念开始？"),
      el("p", "选择一个知识点，查看它用到了什么、被哪些技术使用，或查找两个概念之间的联系。"),
    )
    const first = new Set()
    for (const q of graph.v3?.paths.reading_sequences ?? []) {
      for (const id of q.nodes) if (isLesson(id) && first.size < 8) first.add(id)
    }
    if (!first.size) for (const id of lessons.slice(0, 8)) first.add(id)
    const options = el("div", null, "start-topics")
    for (const id of first) options.append(button(title(id), () => centre(id)))
    root.append(options)
    return
  }
  const end = s.end !== start && isLesson(s.end) ? s.end : ""
  filters.append(
    select(
      "关系类型",
      [
        ["auto", "技术路径优先"],
        ["all", "全部关系最短路径"],
        ["technical", "排除对比与建议"],
      ],
      s.relations ?? "auto",
      (v) => jump({ relations: v, near: "", startTop: true }),
    ),
  )
  const head = el("div", null, "connection-head")
  const intro = el("div")
  intro.append(
    el("small", (node(start).domainIds ?? []).map(name).join(" / ") || ctx.kind(node(start))),
    el("h2", name(start)),
  )
  head.append(
    intro,
    button("阅读正文", () => readNode(start), "read-action"),
  )
  root.append(head)
  if (node(start).definition) root.append(el("p", node(start).definition, "connection-intro"))
  const bar = el("div", null, "destination")
  const search = el("input")
  search.type = "search"
  search.placeholder = "输入终点名称或缩写"
  search.setAttribute("aria-label", "搜索路径终点")
  const other = select("选择路径终点", [], "", go)
  function options() {
    const { text, matches, exact } = mapQuery(search.value)
    const results = lessons.filter(
      (id) => id !== start && (matches(graph.search.get(id)) || exact(id, node(id))),
    )
    other.replaceChildren(
      new Option(results.length ? "选择终点 · " + results.length : "没有匹配项", ""),
      ...results.map((id) => new Option(title(id), id)),
    )
    if (!text) other.value = end
  }
  options()
  search.oninput = options
  search.onkeydown = (e) => {
    if (e.key !== "Enter" || e.isComposing) return
    const { exact } = mapQuery(search.value)
    const match = [...other.options].slice(1).find((o) => exact(o.value, node(o.value)))
    if (match || other.options.length === 2) go((match ?? other.options[1]).value)
    else other.focus()
  }
  bar.append(el("strong", "查找联系"), search, other)
  if (end) bar.append(button("返回邻域", () => go("")))
  root.append(bar)
  const caption = (e) => meanings[e.type] ?? labels[e.type] ?? e.type
  function explain(parent, edges) {
    for (const e of edges) {
      const row = el("section", null, "edge-reason")
      row.append(
        el("strong", name(e.from) + "  " + caption(e) + "  " + name(e.to)),
        el("small", labels[e.status] ?? e.status),
        el("p", e.reason),
      )
      const evidence = (e.sourceIds ?? []).map(node).filter(Boolean)
      for (const entry of evidence) {
        const url = entry.url
        if (!url || !/^https?:\/\//i.test(url)) continue
        const a = el("a", entry.title + " ↗")
        a.href = url
        a.target = "_blank"
        a.rel = "noopener noreferrer"
        row.append(a)
      }
      parent.append(row)
    }
  }
  const empty = s.raw
    ? "可切换关系类型或另选概念。"
    : "仅显示已核关系。切换到原始关系可查看待核记录。"
  if (end) {
    const mode = s.relations ?? "auto"
    let steps = route(start, end, ctx, mode !== "all")
    const fallback = mode === "auto" && !steps.length
    if (fallback) steps = route(start, end, ctx, false)
    legend.textContent = "按相邻关系查找最短路径 · 每一步保留原关系方向"
    if (!steps.length) {
      root.append(el("h3", "当前范围内找不到连接"), el("p", empty))
      return
    }
    root.append(
      el("h3", name(start) + "  到  " + name(end) + "　·　" + steps.length + " 步"),
      el(
        "p",
        "路径可沿关系双向经过。逐条查看下面的理由，不能据此推断整条路径都是必修前置。",
        "muted",
      ),
    )
    if (fallback) root.append(el("p", "未找到纯技术路径，已允许经过对比和建议关系。"))
    const strip = el("nav", null, "route-strip")
    strip.setAttribute("aria-label", "路径中的概念")
    for (const id of [start, ...steps.map((e) => e.to)])
      strip.append(
        button(node(id).titleEn?.length <= 14 ? node(id).titleEn : name(id), () => readNode(id)),
      )
    root.append(strip)
    const list = el("ol", null, "path-steps")
    for (const step of steps) {
      const li = el("li")
      const actions = el("div", null, "edge-actions")
      actions.append(
        button("阅读 " + name(step.to), () => readNode(step.to)),
        button("以此为中心", () => centre(step.to)),
      )
      explain(li, step.edges)
      li.append(actions)
      list.append(li)
    }
    root.append(list)
    return
  }
  const adjacent = neighbours(start, ctx)
  legend.textContent = adjacent.size + " 个相邻概念 · 选中查看理由，点击中心阅读正文"
  if (!adjacent.size) {
    root.append(el("h3", "当前范围没有相邻概念"), el("p", empty))
    return
  }
  const columns = [[], []]
  for (const [id, edges] of adjacent) {
    const out = edges.find((e) => e.from === start && e.type !== "compares_with")
    columns[out ? 0 : 1].push({ id, edges })
  }
  const drawing = el("div", null, "neighbour-map")
  const hub = button(name(start), () => readNode(start), "hub")
  hub.append(el("small", node(start).titleEn || "阅读正文"))
  const info = el("div", null, "connection-detail")
  info.setAttribute("aria-live", "polite")
  const items = new Map()
  function inspect(id) {
    s.near = id
    for (const [key, b] of items) b.setAttribute("aria-pressed", key === id)
    info.replaceChildren()
    const actions = el("div", null, "edge-actions")
    actions.append(
      button("阅读 " + name(id), () => readNode(id), "read-action"),
      button("以此为中心", () => centre(id)),
    )
    info.append(actions)
    explain(info, adjacent.get(id))
  }
  const sides = columns.map((entries, side) => {
    const group = el("div", null, "spokes")
    for (const [i, { id, edges }] of entries.entries()) {
      const b = button(null, () => inspect(id))
      b.append(el("span", name(id)))
      const tags = edges.map((e) =>
        e.type === "compares_with"
          ? "互相对照"
          : e.from === start
            ? caption(e)
            : ({
                requires: "以此为前置",
                recommended: "建议先读中心概念",
                uses: "使用中心技术",
                extends: "在此基础上扩展",
                variant_of: "技术变体",
              }[e.type] ?? caption(e)),
      )
      b.append(el("small", [...new Set(tags)].join(" · ")))
      b.title = title(id) + "\n" + edges.map((e) => e.reason).join("\n")
      items.set(id, b)
      const wire = ctx.svgNode(b, "svg", {
        viewBox: "0 0 100 100",
        preserveAspectRatio: "none",
        "aria-hidden": "true",
      })
      const y = (entries.length / 2 - i) * 100
      ctx.svgNode(wire, "path", {
        d: "M0 50 C45 50 55 " + y + " 100 " + y,
        fill: "none",
        stroke: "currentColor",
        "vector-effect": "non-scaling-stroke",
      })
      group.append(b)
    }
    return group
  })
  drawing.append(sides[0], hub, sides[1])
  root.append(info, drawing)
  inspect(adjacent.has(s.near) ? s.near : items.keys().next().value)
}

export function systemView({
  graph,
  state,
  canvas,
  el,
  button,
  readNode,
  node,
  name,
  isLesson,
  jump,
  legend,
}) {
  const paths = graph.v3?.paths
  const groups = [
    ["embodied", "任务环节", "stage", "question", "verification"],
    ["systems", "系统方案", "style", "interfaces", "debug"],
    ["reading_sequences", "按问题探索", "topic", "hint"],
  ].filter(([key]) => paths?.[key]?.length)
  const root = el("section", null, "connections system-view")
  canvas.append(root)
  if (!groups.length) {
    root.append(
      el("h2", "当前数据未提供系统路径"),
      button("浏览全景", () => jump({ view: 0 })),
    )
    return
  }
  const [key, label, title, intro, check] =
    groups.find((g) => g[0] === state.systemGroup) ?? groups[0]
  const routes = paths[key]
  const tabs = el("div", null, "start-topics")
  for (const [id, text] of groups) {
    const b = button(text, () => jump({ systemGroup: id, systemRow: undefined, startTop: true }))
    b.setAttribute("aria-pressed", key === id)
    tabs.append(b)
  }
  const selected =
    routes[state.systemRow] ?? routes.find((r) => r.nodes.includes(state.id)) ?? routes[0]
  root.append(
    el("small", "系统结构  /  " + label),
    el(
      "h2",
      selected.nodes.includes(state.id) && isLesson(state.id)
        ? name(state.id) + " · " + label
        : "从任务理解技术",
    ),
    tabs,
  )
  const grid = el("div", null, "system-grid")
  const menu = el("nav")
  menu.setAttribute("aria-label", label)
  routes.forEach((r, i) => {
    const b = button(r[title], () => jump({ systemRow: i, startTop: true }))
    b.setAttribute("aria-pressed", r === selected)
    if (r.nodes.includes(state.id)) b.append(el("small", " · 含当前节点"))
    menu.append(b)
  })
  const body = el("section")
  body.append(el("h3", selected[title]))
  if (selected[intro]) body.append(el("p", selected[intro], "system-intro"))
  if (isLesson(state.id) && !routes.some((r) => r.nodes.includes(state.id))) {
    const related = groups.find(([id]) => paths[id].some((r) => r.nodes.includes(state.id)))
    if (related)
      body.append(
        button("在「" + related[1] + "」中查看" + name(state.id), () =>
          jump({ systemGroup: related[0], systemRow: undefined, startTop: true }),
        ),
      )
    else
      body.append(
        button("查看" + name(state.id) + "的关系", () =>
          jump({ view: 6, near: "", end: "", startTop: true }),
        ),
      )
  }
  for (const id of selected.nodes.filter(isLesson)) {
    const n = node(id)
    const line = el("div", null, "system-node")
    const read = button(name(id) + (n.titleEn ? " · " + n.titleEn : ""), () =>
      readNode(id, undefined, selected.topic),
    )
    if (id === state.id) read.setAttribute("aria-current", "true")
    line.append(
      read,
      button("看关系", () => jump({ view: 6, id, near: "", end: "", startTop: true })),
    )
    if (n.definition) line.append(el("p", n.definition))
    if (key === "systems" && typeof n.outputs === "string")
      line.append(el("small", "输出 · " + n.outputs))
    body.append(line)
  }
  if (check && selected[check]) body.append(el("h4", "怎样检查"), el("p", selected[check]))
  grid.append(menu, body)
  root.append(grid)
  const active = menu.querySelector('[aria-pressed="true"]')
  if (active)
    menu.scrollTop =
      active.getBoundingClientRect().top -
      menu.getBoundingClientRect().top -
      (menu.clientHeight - active.offsetHeight) / 2
  legend.textContent = "同一个概念可出现在多个环节 · 分组表示应用场景，不代表必修顺序"
}
