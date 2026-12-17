import { indexGraph, tables } from "../graph.ts"

const $ = (id) => document.getElementById(id)
const names = ["全景", "前置依赖", "Venn 交叉", "技术演进", "训练工程", "前沿追踪"]
const hints = [
  "选择领域或任务展开，点击节点聚焦",
  "箭头指向必修前置，清单按学习顺序排列",
  "在节点详情中加入两到三个比较目标",
  "箭头指向技术前身，日期仅用于排序",
  "按任务查看方法与工程约束",
  "按机构、年份或成果类型筛选",
]
const labels = {
  concepts: "概念与导航",
  models: "模型",
  papers: "论文",
  projects: "项目",
  institutions: "机构",
  sources: "来源",
  domain: "领域",
  task: "任务",
  concept: "概念",
  algorithm: "算法",
  training: "训练方法",
  math: "数学",
  engineering: "工程",
  verified: "已核",
  pending: "待核",
  stub: "占位",
  requires: "必修",
  recommended: "建议",
  extends: "继承",
  compares_with: "对比",
  uses: "使用",
  proposes: "提出",
  implements: "实现",
  evaluated_on: "评测于",
}
const fields = {
  titleEn: "英文名",
  aliases: "别名",
  definition: "定义",
  problem: "问题",
  principle: "原理",
  example: "实例",
  failure: "失效条件与易混点",
  inputs: "输入",
  outputs: "输出",
  steps: "步骤",
  targetSource: "目标来源",
  parameterUpdate: "参数更新",
  resourceCost: "资源代价",
  diagnostics: "排障依据",
  symbols: "符号",
  application: "用途",
  formula: "公式",
  shapes: "维度",
  code: "代码",
  core: "核心数据流与验证",
  learning: "学习要求",
  version: "版本",
  releasedAt: "发布日期",
  publishedAt: "发表日期",
  authors: "作者",
  baseline: "基线",
  change: "改动",
  conditions: "实验条件",
  findings: "结论",
  limitations: "局限",
  openness: "开放情况",
  entrypoint: "入口",
  revision: "版本标识",
  license: "许可",
  locator: "定位",
  verifiedAt: "核验日",
}
const el = (tag, value, cls) => {
  const node = document.createElement(tag)
  if (value != null) node.textContent = value
  if (cls) node.className = cls
  return node
}
function button(title, fn, cls) {
  const b = el("button", title, cls)
  b.onclick = fn
  return b
}
function select(title, options, value, change) {
  const input = el("select")
  input.setAttribute("aria-label", title)
  for (const [key, name] of options) input.add(new Option(name, key))
  input.value = value
  input.onchange = () => change(input.value)
  return input
}
const levels = [1, 2, 3, 4, 5].map((i) => [i, "L" + i])
const raw = JSON.parse($("index").textContent)
let graph = indexGraph(raw.data, raw.articles)
const initial = () => ({
  view: 0,
  id: "",
  scale: 1,
  depth: 2,
  minutes: 600,
  rest: 60,
  check: 0,
  task: "",
  year: "",
  org: "",
  category: "",
  page: 0,
})
let state = initial(),
  targets = [],
  history = [],
  temporary = false
const key = "quartz.map.v1:" + location.pathname
let progress = new Map(),
  storageBlocked = false
const notice = (t) => ($("notice").textContent = t)
function save() {
  if (temporary || storageBlocked) return
  try {
    localStorage.setItem(key, JSON.stringify(record()))
  } catch {
    $("storage").textContent = "浏览器存储不可用，进度仅在当前页保留，可手动导出。"
  }
}
const node = (id) => graph.nodes.get(id)
const name = (id) => node(id)?.title || id
const kind = (n) => labels[n.table === "concepts" ? n.kind : n.table]
const out = (id) => graph.outgoing.get(id) ?? []
const incoming = (id) => graph.incoming.get(id) ?? []
const record = () => ({
  version: 1,
  levels: Object.fromEntries(progress),
  targets,
  depth: state.depth,
  minutes: state.minutes,
  rest: state.rest,
  check: state.check,
})
function validateProgress(r) {
  const valid = (v) => Number.isInteger(v) && v >= 0
  if (
    r.version !== 1 ||
    !r.levels ||
    typeof r.levels !== "object" ||
    Array.isArray(r.levels) ||
    !Array.isArray(r.targets) ||
    r.targets.length > 3 ||
    new Set(r.targets).size !== r.targets.length ||
    ![r.depth, r.minutes, r.rest, r.check].every(valid) ||
    r.depth < 1 ||
    r.depth > 5
  )
    throw Error("进度版本或格式无效")
  const entries = Object.entries(r.levels)
  if (entries.some(([, v]) => !valid(v) || v > 5)) throw Error("掌握等级无效")

  return entries
}
function restore(r) {
  targets = r.targets.filter((id) => node(id))
  for (const k of ["depth", "minutes", "rest", "check"]) state[k] = r[k]
}
try {
  const stored = JSON.parse(localStorage.getItem(key) || "null")
  if (stored) {
    progress = new Map(validateProgress(stored))
    restore(stored)
  }
} catch {
  storageBlocked = true
  $("storage").textContent = "无法读取本机进度，可使用导入和导出。"
}
$("export").onclick = () => {
  const a = el("a")
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(record(), null, 2)], { type: "application/json" }),
  )
  a.download = "learning-progress.json"
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
$("import").onclick = () => $("progress").click()
$("progress").onchange = async (e) => {
  try {
    const r = JSON.parse(await e.target.files[0].text())
    const entries = validateProgress(r)
    const unknown = [...Object.keys(r.levels), ...r.targets].filter((id) => !node(id))
    if (unknown.length) throw Error("未导入，未知 ID：" + unknown.join("、"))
    const conflicts = entries.filter(([id, v]) => progress.has(id) && progress.get(id) !== v)
    if (
      !confirm(
        "将导入 " +
          entries.length +
          " 项，覆盖当前计划及 " +
          conflicts.length +
          " 条冲突进度。继续吗？",
      )
    )
      return
    progress = new Map([...progress, ...entries])
    restore(r)
    render()
    notice("进度已导入")
  } catch (err) {
    notice(err.message)
  } finally {
    e.target.value = ""
  }
}
$("load").onclick = () => $("files").click()
$("files").onchange = async (e) => {
  try {
    const files = [...e.target.files]
    let data
    if (![1, 7].includes(files.length)) throw Error("请选择单份索引或完整七表")
    if (files.length === 1) data = JSON.parse(await files[0].text()).data
    else {
      data = {}
      for (const table of tables) {
        const file = files.find((f) => f.name === table + ".json")
        if (!file) throw Error("缺少 " + table + ".json")
        data[table] = JSON.parse(await file.text())
      }
    }
    graph = indexGraph(data)
    temporary = true
    progress = new Map()
    targets = []
    reset()
    notice("临时数据和进度仅在本页有效，可手动导出。刷新恢复本站内容。")
  } catch (err) {
    notice("加载失败，保留原图：" + err.message)
  } finally {
    e.target.value = ""
  }
}
function jump(changes) {
  history.push({ ...state, x: $("canvas").scrollLeft, y: $("canvas").scrollTop })
  state = { ...state, page: 0, scale: 1, ...changes }
  $("query").value = ""
  $("type").value = ""
  search()
  render()
}
function reset() {
  history = []
  state = {
    ...initial(),
    depth: state.depth,
    minutes: state.minutes,
    rest: state.rest,
    check: state.check,
  }
  $("query").value = ""
  $("type").value = ""
  search()
  render()
}
function focus(id) {
  jump({ id, view: 0 })
  if (innerWidth <= 900) $("detail").scrollIntoView({ block: "start" })
}
$("back").onclick = () => {
  state = history.pop()
  $("query").value = ""
  $("type").value = ""
  search()
  render()
  $("canvas").scrollTo(state.x, state.y)
}
$("reset").onclick = reset
function resize(k) {
  state.scale = Math.max(0.5, Math.min(2.5, k))
  const svg = $("canvas").querySelector("svg[data-map]")
  if (svg) svg.style.width = svg.viewBox.baseVal.width * state.scale + "px"
  $("zoom").textContent = Math.round(state.scale * 100) + "%"
}
$("plus").onclick = () => resize(state.scale + 0.25)
$("minus").onclick = () => resize(state.scale - 0.25)
$("zoom").onclick = () => resize(1)
for (const [i, title] of names.entries())
  $("tabs").append(button(title, () => jump({ view: i, single: false })))
$("type").add(new Option("所有类型", ""))
for (const t of tables.slice(0, -1)) $("type").add(new Option(labels[t], t))
function item(id, caption) {
  const b = button(name(id), () => focus(id), "item")
  b.append(el("small", caption ?? [kind(node(id)), id, labels[node(id).status]].join(" · ")))
  return b
}
function search() {
  const q = $("query").value.normalize("NFKC").trim().toLowerCase(),
    type = $("type").value
  const list = $("results")
  list.replaceChildren()
  if (!q && !type) return
  const ids = [...graph.search]
    .filter(([id, text]) => (!type || node(id).table === type) && text.includes(q))
    .map(([id]) => id)
  list.append(el("small", ids.length ? ids.length + " 项结果" : "没有匹配项"))
  paginate(list, ids, (id) => item(id))
}
function paginate(box, ids, make) {
  let offset = 0
  const more = button("加载更多", next)
  function next() {
    more.remove()
    for (const id of ids.slice(offset, offset + 40)) box.append(make(id))
    offset += 40
    if (offset < ids.length) box.append(more)
  }
  next()
}
$("query").oninput = search
$("type").onchange = search
const subfields = {
  level: "等级",
  minutes: "分钟",
  requirement: "要求",
  flow: "数据流",
  assumptions: "假设",
  alternatives: "替代方案",
  validation: "验证方法",
  paper: "论文",
  trainingCode: "训练代码",
  weights: "权重",
  data: "数据",
  license: "许可",
  status: "状态",
  sourceIds: "依据",
  institutionIds: "机构",
  name: "姓名",
}
function formatValue(v) {
  if (Array.isArray(v)) return v.map(formatValue).join("、")
  if (v && typeof v === "object")
    return Object.entries(v)
      .map(([k, x]) => (subfields[k] ?? k) + " · " + formatValue(x))
      .join("　")
  return String(v ?? "未知")
}
function detail() {
  const box = $("detail"),
    id = state.id,
    n = node(id)
  box.replaceChildren()
  if (!n) {
    box.append(
      el("small", "学习工作区"),
      el("h2", "从一个目标开始"),
      el("p", "搜索知识点或在地图中选择节点，查看定义、前置要求和来源。"),
      el("h3", "对比与规划"),
      el("p", "将两个或三个目标加入比较，查看共同基础。前置依赖视图可按深度与可用时间安排学习。"),
      el("h3", "资料状态"),
      el("p", "待核资料与占位节点可浏览。学习依赖只使用已核关系。"),
    )
    return
  }
  box.append(el("small", kind(n) + " · " + labels[n.status] + " · " + id), el("h2", n.title))
  const add = button(
    targets.includes(id) ? "移出比较" : "加入比较",
    () => {
      if (targets.includes(id)) targets = targets.filter((x) => x !== id)
      else if (targets.length < 3) targets.push(id)
      else return notice("最多选择三个目标")
      render()
    },
    "primary",
  )
  const tools = el("div", null, "row")
  tools.append(
    add,
    button("学习路线", () => jump({ view: 1, single: true })),
    select(
      "掌握等级",
      [[0, "未学习"], ...levels.map(([i]) => [i, "已掌握 L" + i])],
      progress.get(id) || 0,
      (v) => {
        progress.set(id, +v)
        render()
      },
    ),
  )
  box.append(tools)
  function link(title, href) {
    const a = el("a", title)
    a.href = href
    box.append(a)
  }
  for (const a of graph.pages.get(id) ?? [])
    link("阅读 · " + a.title, "./" + a.slug.split("/").map(encodeURIComponent).join("/") + ".html")
  for (const url of [n.url, n.repository])
    if (typeof url === "string" && /^https?:\/\//i.test(url) && URL.canParse(url)) link(url, url)
  for (const [k, title] of Object.entries(fields)) {
    const v = n[k]
    if (v == null || v === "" || (Array.isArray(v) && !v.length)) continue
    box.append(el("h3", title))
    for (const value of Array.isArray(v) ? v : [v]) box.append(el("p", formatValue(value)))
  }
  if (n.quiz) {
    const d = el("details")
    d.append(el("summary", n.quiz.question), el("p", n.quiz.answer))
    box.append(d)
  }
  const sources = new Set(n.sourceIds)
  for (const org of new Set(
    [n, ...(Array.isArray(n.authors) ? n.authors : [])].flatMap((a) => a?.institutionIds ?? []),
  ))
    box.append(item(org, "署名机构"))
  for (const edge of [...out(id), ...incoming(id)]) {
    const forward = edge.from === id
    box.append(
      item(
        forward ? edge.to : edge.from,
        (forward ? "→ " : "← ") + labels[edge.type] + " · " + edge.reason,
      ),
    )
    for (const s of edge.sourceIds) sources.add(s)
  }
  if (sources.size) box.append(el("h3", "核验依据"))
  for (const s of sources) box.append(item(s))
}
const canvas = $("canvas"),
  output = $("output"),
  filters = $("filters")
function svgNode(parent, tag, attrs, value) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", tag)
  for (const [k, v] of Object.entries(attrs)) s.setAttribute(k, v)
  if (value != null) s.textContent = value
  parent.append(s)
  return s
}
function empty(title, description) {
  const box = el("div", null, "empty")
  const icon = svgNode(box, "svg", { viewBox: "0 0 140 84", "aria-hidden": "true" })
  svgNode(icon, "path", {
    d: "M15 49 L57 16 L125 30 L82 70 Z M57 16 L82 70",
    fill: "none",
    stroke: "#6f9b9a",
    "stroke-width": 2,
    "stroke-dasharray": "4 4",
  })
  for (const [cx, cy] of [
    [15, 49],
    [57, 16],
    [125, 30],
    [82, 70],
  ])
    svgNode(icon, "circle", { cx, cy, r: 9, fill: "#e0f1ed", stroke: "#21776e", "stroke-width": 2 })
  box.append(el("h2", title), el("p", description))
  canvas.append(box)
}
function svgMap(w, h) {
  return svgNode(canvas, "svg", {
    "data-map": "",
    viewBox: [0, 0, w, h].join(" "),
    width: w,
    role: "group",
    "aria-label": names[state.view],
  })
}
function interactive(g, title, fn) {
  g.setAttribute("role", "button")
  g.setAttribute("tabindex", "0")
  g.setAttribute("aria-label", title)
  g.onclick = fn
  g.onkeydown = (e) => {
    if (["Enter", " "].includes(e.key)) {
      e.preventDefault()
      fn()
    }
  }
  svgNode(g, "title", {}, title)
}
function diagram(ids, center = "", caption = () => "", heading = "全部") {
  const list = [...new Set(ids)].filter((id) => id !== center)
  if (!list.length && !center) return empty("暂无匹配节点", "可以切换筛选条件或搜索其他节点。")
  state.page = Math.min(state.page, Math.max(0, Math.ceil(list.length / 18) - 1))
  const start = state.page * 18,
    visible = list.slice(start, start + 18)
  const width = 640,
    height = Math.max(272, 90 + Math.ceil(visible.length / 3) * 94)
  const svg = svgMap(width, height)
  function card(id, x, y, active) {
    const g = svgNode(svg, "g", { transform: "translate(" + x + " " + y + ")" })
    const title = name(id)
    interactive(g, title, () => focus(id))
    svgNode(g, "rect", {
      x: -96,
      y: -33,
      width: 192,
      height: 66,
      rx: 10,
      stroke: active ? "#16756b" : "#aec9cf",
      fill: active ? "#d5f2e8" : "white",
    })
    const t = svgNode(g, "text", { y: -3 }, title)
    const sub = svgNode(
      g,
      "text",
      { y: 20, style: "font-size:12px;fill:#496379" },
      caption(id) || kind(node(id)),
    )
    for (const line of [t, sub]) {
      while (line.getComputedTextLength() > 176 && line.textContent.length > 2)
        line.textContent = line.textContent.slice(0, -2) + "…"
    }
  }
  const pos = visible.map((_, i) => [112 + (i % 3) * 208, 128 + Math.floor(i / 3) * 94])
  if (visible.length) {
    const mid = pos.at(-1)[1]
    svgNode(svg, "path", { d: "M320 68 V80 H8 V" + mid, stroke: "#8bb4af", fill: "none" })
    for (const [x, y] of pos)
      svgNode(svg, "path", {
        d: "M8 " + y + " V" + (y - 44) + " H" + x + " V" + (y - 33),
        stroke: "#8bb4af",
        fill: "none",
      })
  }
  if (center) card(center, 320, 37, true)
  else
    svgNode(svg, "text", { x: 320, y: 50, style: "font-weight:600" }, heading + " · " + list.length)
  visible.forEach((id, i) => card(id, ...pos[i], false))
  if (!visible.length) svgNode(svg, "text", { x: 320, y: 154 }, "没有更多关联节点")
  if (list.length > 18) {
    const prev = button("上一页", () => {
      state.page--
      render()
    })
    const next = button("下一页", () => {
      state.page++
      render()
    })
    prev.disabled = !start
    next.disabled = start + 18 >= list.length
    output.append(prev, "　" + (state.page + 1) + " / " + Math.ceil(list.length / 18) + "　", next)
  }
}
function overview() {
  const id = state.id
  if (!id) {
    const roots = [...graph.nodes.values()].filter((n) => ["domain", "task"].includes(n.kind))
    diagram(
      roots.length ? roots.map((n) => n.id) : [...graph.nodes.keys()],
      "",
      (k) => kind(node(k)) + " · " + (graph.groups.get(k)?.length || 0) + " 项",
      "知识入口",
    )
  } else {
    const near = new Map()
    for (const k of graph.groups.get(id) ?? []) near.set(k, "成员")
    for (const k of [...(node(id).domainIds ?? []), ...(node(id).taskIds ?? [])])
      near.set(k, "所属")
    for (const e of incoming(id)) near.set(e.from, "← " + labels[e.type])
    for (const e of out(id)) near.set(e.to, "→ " + labels[e.type])
    diagram([...near.keys()], id, (k) => near.get(k))
  }
}
function levelFilter() {
  filters.append(
    select(
      "目标深度",
      levels.map(([i]) => [i, "目标 L" + i]),
      state.depth,
      (v) => {
        state.depth = +v
        state.page = 0
        render()
      },
    ),
  )
}
function trail(plan, id) {
  const path = [name(id)]
  while (plan.parent.has(id)) {
    id = plan.parent.get(id)
    path.unshift(name(id))
  }
  return path.join(" → ")
}
function learning() {
  levelFilter()
  for (const [k, title] of [
    ["minutes", "总计"],
    ["rest", "休息"],
    ["check", "自检"],
  ]) {
    const l = el("label", title),
      input = el("input")
    input.type = "number"
    input.min = 0
    input.value = state[k]
    input.onchange = () => {
      if (input.value === "" || !input.validity.valid) {
        input.value = state[k]
        return
      }
      state[k] = Number(input.value)
      render()
    }
    l.append(input, "分")
    filters.append(l)
  }
  const roots =
    state.single && state.id ? [state.id] : targets.length ? targets : state.id ? [state.id] : []
  if (!roots.length) return empty("选择学习目标", "搜索后选择一个节点，或加入多个比较目标。")
  const plan = graph.closure(roots, state.depth)
  let used = state.rest + state.check,
    blocked = used > state.minutes,
    unknown = 0
  const captions = new Map(),
    recs = new Set()
  for (const id of plan.ids) {
    const n = node(id),
      l = plan.levels.get(id),
      known = progress.get(id) || 0
    let minutes = 0
    for (let i = known + 1; i <= l; i++) {
      const value = n.learning?.find((a) => a.level === i)?.minutes
      if (value == null) {
        minutes = null
        break
      }
      minutes += value
    }
    if (minutes === null) {
      unknown++
      blocked = true
    } else if (minutes + used > state.minutes) blocked = true
    const mark =
      minutes === 0
        ? "已掌握"
        : minutes === null
          ? "估时未知"
          : (blocked ? "暂缓 " : "安排 ") + minutes + " 分"
    if (!blocked) used += minutes
    captions.set(id, "L" + l + " · " + mark)
    for (const e of out(id)) if (e.type === "recommended" && !plan.levels.has(e.to)) recs.add(e.to)
  }
  diagram(plan.ids, "", (id) => captions.get(id), "必修顺序")
  output.append(
    el(
      "h3",
      "已安排学习 " + (used - state.rest - state.check) + " 分钟 · 未知估时 " + unknown + " 项",
    ),
  )
  if (blocked) output.append(el("p", "估时缺失或时间不足，从首个缺口起暂停排入后续未掌握项。"))
  paginate(output, plan.ids, (id) => item(id, captions.get(id) + " · " + trail(plan, id)))
  if (recs.size) output.append(el("h3", "建议补充"))
  for (const id of recs) output.append(item(id))
}
function venn() {
  levelFilter()
  const count = targets.length
  if (count < 2) return empty("选择两个或三个目标", "在节点详情中点击「加入比较」，再回到这里。")
  const plans = targets.map((id) => graph.closure([id], state.depth))
  const sets = Array.from({ length: 1 << count }, () => [])
  for (const id of graph.nodes.keys()) {
    let mask = 0
    plans.forEach((p, i) => {
      if (p.levels.has(id) && id !== targets[i]) mask |= 1 << i
    })
    if (mask) sets[mask].push(id)
  }
  const svg = svgMap(600, count === 3 ? 460 : 320)
  const centers =
    count === 3
      ? [
          [220, 162],
          [380, 162],
          [300, 295],
        ]
      : [
          [225, 160],
          [375, 160],
        ]
  centers.forEach(([cx, cy], i) => {
    const color = ["#118573", "#466fca", "#be7624"][i]
    svgNode(svg, "circle", {
      cx,
      cy,
      r: 139,
      stroke: color,
      fill: color,
      "fill-opacity": 0.12,
      "stroke-width": 2,
    })
    svgNode(
      svg,
      "text",
      {
        x: cx + (i === 0 ? -56 : i === 1 ? 56 : 0),
        y: i === 2 ? 402 : 78,
        style: "font-weight:700",
      },
      "ABC"[i],
    )
  })
  const pos =
    count === 3
      ? [
          [152, 150],
          [448, 150],
          [300, 112],
          [300, 340],
          [220, 245],
          [380, 245],
          [300, 197],
        ]
      : [
          [171, 163],
          [429, 163],
          [300, 163],
        ]
  pos.forEach(([x, y], i) => {
    const mask = i + 1,
      ids = sets[mask],
      title = targets.map((_, j) => (mask & (1 << j) ? "ABC"[j] : "")).join("")
    const group = el("details")
    group.open = mask === sets.length - 1
    group.append(el("summary", title + " 区 · " + ids.length + (ids.length ? " 项" : " · 空集")))
    const g = svgNode(svg, "g", {})
    interactive(g, title + " 区", () => {
      group.open = true
      group.scrollIntoView({ block: "nearest" })
    })
    svgNode(g, "rect", {
      x: x - 29,
      y: y - 19,
      width: 58,
      height: 38,
      rx: 15,
      fill: "white",
      stroke: "#a6b9bc",
    })
    svgNode(g, "text", { x, y: y + 5 }, ids.length)
    paginate(group, ids, (id) =>
      item(
        id,
        plans
          .filter((_, j) => mask & (1 << j))
          .map((p) => trail(p, id))
          .join(" ｜ "),
      ),
    )
    output.append(group)
  })
}
function browse() {
  const all = [...graph.nodes.values()]
  let rows
  function filter(key, title, options) {
    filters.append(
      select(title, [["", title], ...options], state[key], (v) => {
        state[key] = v
        state.page = 0
        render()
      }),
    )
  }
  const date = (n) => String(n.releasedAt || n.publishedAt || "")
  if (state.view === 3) {
    rows = all.filter(
      (n) => [...out(n.id), ...incoming(n.id)].some((e) => e.type === "extends") || date(n),
    )
  } else if (state.view === 4) {
    const tasks = all.filter((n) => n.kind === "task")
    filter(
      "task",
      "全部任务",
      tasks.map((t) => [t.id, t.title]),
    )
    rows = all.filter((n) =>
      state.task
        ? (n.taskIds ?? []).includes(state.task)
        : ["training", "engineering", "algorithm", "task"].includes(n.kind),
    )
  } else {
    const orgs = all.filter((n) => n.table === "institutions")
    filter(
      "org",
      "全部机构",
      orgs.map((n) => [n.id, n.title]),
    )
    filter(
      "category",
      "全部成果",
      ["papers", "models", "projects"].map((t) => [t, labels[t]]),
    )
    const years = [...new Set(all.map((n) => date(n).slice(0, 4)).filter(Boolean))].sort().reverse()
    filter(
      "year",
      "全部年份",
      years.map((y) => [y, y]),
    )
    rows = all.filter(
      (n) =>
        ["papers", "models", "projects"].includes(n.table) &&
        (!state.category || state.category === n.table) &&
        date(n).startsWith(state.year) &&
        (!state.org ||
          [n, ...(Array.isArray(n.authors) ? n.authors : [])].some((a) =>
            a?.institutionIds?.includes(state.org),
          )),
    )
  }
  rows.sort((a, b) => date(b).localeCompare(date(a)))
  const info = (n) =>
    [
      date(n),
      kind(n),
      ...out(n.id)
        .filter((e) => e.type === "extends")
        .map((e) => "继承 " + name(e.to)),
    ]
      .filter(Boolean)
      .join(" · ")
  diagram(
    rows.map((n) => n.id),
    "",
    (id) => info(node(id)),
    names[state.view],
  )
  paginate(output, rows, (n) => item(n.id, info(n)))
}
function render() {
  const total = graph.nodes.size
  $("status").textContent =
    (temporary ? "临时 · " : "") + total + " 个实体及来源 · " + graph.edgeCount + " 条已核关系"
  $("back").disabled = !history.length
  $("choices").replaceChildren()
  targets.forEach((id, i) =>
    $("choices").append(
      button(
        "ABC"[i] + " · " + name(id) + " ×",
        () => {
          targets.splice(i, 1)
          render()
        },
        "chip",
      ),
    ),
  )
  if (targets.length)
    $("choices").append(
      button("比较", () => jump({ view: 2 }), "chip"),
      button("联合规划", () => jump({ view: 1, single: false }), "chip"),
    )
  const v = state.view
  Array.from($("tabs").children).forEach((tab, i) =>
    tab.setAttribute("aria-pressed", String(i === v)),
  )
  $("heading").textContent = names[v]
  $("hint").textContent = hints[v]
  canvas.replaceChildren()
  output.replaceChildren()
  filters.replaceChildren()
  if (!total)
    empty(
      "还没有知识数据",
      "七个集合当前为空。可临时加载本机数据，或在仓库外的数据根目录 data/ 中维护数据并重新构建。",
    )
  else [overview, learning, venn, browse, browse, browse][v]()
  const svg = canvas.querySelector("svg[data-map]")
  for (const id of ["plus", "minus", "zoom"]) $(id).disabled = !svg
  if (svg && state.scale === 1)
    state.scale = Math.min(1, Math.max(0.65, canvas.clientWidth / svg.viewBox.baseVal.width))
  resize(state.scale)
  detail()
  save()
}
try {
  const target = decodeURIComponent(location.hash.slice(1))
  if (node(target)) state.id = target
  else if (target) notice("未找到节点：" + target)
} catch {
  notice("节点地址编码无效")
}
render()
