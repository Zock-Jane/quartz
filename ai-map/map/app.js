import {
  studyGuide,
  articleBody,
  connectReading,
  showComparison,
  experiment,
  attentionLab,
} from "./reader.js"
import { indexArticles, indexGraph, mapQuery, tables } from "../graph.ts"
import { coreFiles, v3Files, readV3 } from "../v3.ts"
import { drawView } from "./views.js"
const $ = (id) => document.getElementById(id)
const names = [
  "全景地图",
  "前置依赖",
  "技术演进",
  "节点详情",
  "训练工程",
  "前沿追踪",
  "关系探索",
  "系统结构",
]
const labels = {
  architecture: "架构",
  benchmark: "评测",
  dataset: "数据集",
  method: "方法",
  model_case: "模型案例",
  dataset_case: "数据案例",
  implementation_case: "实现案例",
  research_result: "研究成果",
  software_release: "软件版本",
  repository: "代码仓库",
  organization_or_team: "机构与团队",
  paper: "论文",
  reference: "参考资料",
  applied_to: "应用",
  evaluated_by: "评估",
  variant_of: "变体",
  illustrated_by: "示例成果",
  documented_by: "论文记录",
  project: "项目",
  associated_with: "关联机构",
  implemented_in: "实现版本",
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
const config = JSON.parse($("index").textContent)
$("index").remove()
const library = config.portable ? await window.quartzLibrary : null
async function readIndex(file) {
  const response = await fetch("./static/" + file + ".json", { cache: "no-store" })
  if (!response.ok) throw Error(file + " " + response.status)
  return response.json()
}
let version, graph
try {
  if (library) graph = library.graph
  else if (config.wsPort) {
    const [data, manifest] = await Promise.all([
      readIndex("knowledgeIndex"),
      readIndex("mapArticles"),
    ])
    graph = indexGraph(data.data, manifest.articles)
    version = manifest.version
  } else graph = indexGraph(config.data, config.articles)
} catch (error) {
  $("notice").textContent =
    "地图加载失败，请确认预览服务正在运行或重新导出静态站点。" + error.message
  throw error
}
async function syncPreview(contentOnly) {
  if (temporary) return
  if (contentOnly) {
    if (state.view === 3) await refreshBody?.()
    return
  }
  const manifest = await readIndex("mapArticles")
  if (temporary) return
  if (manifest.frontend !== config.frontend) {
    location.reload()
    return
  }
  if (manifest.version !== version) {
    const data = await readIndex("knowledgeIndex")
    if (temporary) return
    const next = indexGraph(data.data, manifest.articles)
    graph = next
    version = manifest.version
    restore(record())
    if (!node(state.id)) state.id = ""
    history = []
    saved = []
    setup()
    if (state.view === 3) details = false
    render()
  } else {
    graph.pages = indexArticles(graph.nodes, manifest.articles)
    if (state.view === 3) render()
    else if (details) panel()
  }
}
function watchPreview() {
  if (temporary) return
  const socket = new WebSocket(
    (location.protocol === "https:" ? "wss://" : "ws://") + location.hostname + ":" + config.wsPort,
  )
  let queue = Promise.resolve()
  function update(event) {
    queue = queue
      .then(() => syncPreview(event.data === "content"))
      .catch((error) => notice("更新失败，保留原图。" + error.message))
  }
  socket.onmessage = update
  socket.onopen = update
  socket.onclose = () => setTimeout(watchPreview, 2000)
}
const initial = (view = 0) => ({
  view,
  id: "",
  depth: 2,
  scale: 0,
  x: 0,
  y: 0,
  page: 0,
  lines: true,
  raw: !!graph.v3,
  org: "",
  category: "",
  year: "",
  task: "",
  layer: "",
  track: "",
  expanded: [],
  single: true,
  list: false,
})
let state = initial(),
  history = [],
  saved = [],
  targets = [],
  favorites = [],
  recent = [],
  temporary = false,
  locked = false,
  mode = "index",
  details = false
const key = library ? "quartz.reader.progress:" + library.id : "quartz.map.v1:" + location.pathname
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
const typeOf = (n) =>
  n.table === "concepts"
    ? n.kind
    : n.table === "sources"
      ? "sources"
      : n.kind && Object.hasOwn(labels, n.kind)
        ? n.kind
        : n.table
const kind = (n) => labels[typeOf(n)] || typeOf(n)
const out = (id) => (state.raw ? graph.rawOut : graph.outgoing).get(id) ?? []
const incoming = (id) => (state.raw ? graph.rawIn : graph.incoming).get(id) ?? []
const record = () => ({
  version: 2,
  levels: Object.fromEntries(progress),
  targets,
  depth: state.depth,
  favorites,
  recent,
})
function validateProgress(r) {
  const valid = (v) => Number.isInteger(v) && v >= 0
  if (
    ![1, 2].includes(r.version) ||
    (r.version === 2 &&
      [r.favorites, r.recent].some(
        (list) => !Array.isArray(list) || list.some((id) => typeof id !== "string"),
      )) ||
    !r.levels ||
    typeof r.levels !== "object" ||
    Array.isArray(r.levels) ||
    !Array.isArray(r.targets) ||
    r.targets.length > 3 ||
    new Set(r.targets).size !== r.targets.length ||
    !valid(r.depth) ||
    (r.version === 1 && ![r.minutes, r.rest, r.check].every(valid)) ||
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
  state.depth = r.depth
  if (r.version === 2) {
    favorites = r.favorites.filter((id) => node(id))
    recent = r.recent.filter((id) => node(id))
  }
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
    const unknown = [
      ...Object.keys(r.levels),
      ...r.targets,
      ...(r.favorites ?? []),
      ...(r.recent ?? []),
    ].filter((id) => !node(id))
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
    const filesByName = new Map(files.map((f) => [f.name, f]))
    if (filesByName.size !== files.length) throw Error("文件名重复")
    if (coreFiles.some((k) => filesByName.has(k))) {
      // V3 also ships papers.json as a redundant bibliography.
      if (tables.some((t) => t !== "papers" && filesByName.has(t + ".json")))
        throw Error("请勿混合两种格式")
      data = readV3(
        new Map(
          await Promise.all(
            v3Files
              .filter((k) => filesByName.has(k))
              .map(async (k) => [k, await filesByName.get(k).text()]),
          ),
        ),
      )
    } else if (files.length === 1) data = JSON.parse(await files[0].text()).data
    else if (files.length === 7) {
      data = {}
      for (const table of tables) {
        const file = filesByName.get(table + ".json")
        if (!file) throw Error("缺少 " + table + ".json")
        data[table] = JSON.parse(await file.text())
      }
    } else throw Error("请选择 V3 文件、完整七表或一份索引")
    graph = indexGraph(data)
    temporary = true
    progress = new Map()
    targets = []
    recent = []
    favorites = []
    saved = []
    history = []
    state = initial()
    locked = false
    setup()
    render()
    notice("临时数据与进度仅在当前页有效，刷新恢复原库")
  } catch (err) {
    notice("加载失败，保留原图：" + err.message)
  } finally {
    e.target.value = ""
  }
}
const axes = ["学科领域", "任务能力", "对象类型", "技术路线", "模型与项目", "研究机构", "学习计划"]
const defaults = [0, 6, 3, 0, 1, 5, 0, 1]
const symbols = {
  domain: "▦",
  task: "◎",
  concept: "○",
  math: "ƒ",
  algorithm: "◇",
  training: "△",
  architecture: "⬡",
  engineering: "▤",
  models: "▧",
  papers: "▯",
  projects: "⌘",
  institutions: "⌂",
  dataset: "▥",
  benchmark: "◫",
}
const symbol = (n) => symbols[typeOf(n)] || symbols[n.table] || "·"
const iconPaths = {
  brand: "M2 8L12 3 22 8 12 13Z M2 12L12 17 22 12 M2 16L12 21 22 16",
  index: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  find: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6",
  fav: "M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z",
  recent: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 6v6l4 2",
  learn: "M3 5h12M3 12h7M3 19h9M14 13l3 3 5-6",
  read: "M3 4q5-2 9 1 4-3 9-1v15q-5-2-9 1-4-3-9-1zM12 5v15",
  files: "M3 6a9 3 0 1 0 18 0 9 3 0 1 0-18 0v12a9 3 0 1 0 18 0V6M3 12a9 3 0 1 0 18 0",
}
const headings = {
  brand: "回到全景",
  index: "知识索引",
  find: "搜索",
  fav: "我的收藏",
  recent: "最近访问",
  learn: "学习计划",
  read: "节点详情",
  files: "本地数据",
}
for (const [id, path] of Object.entries(iconPaths)) {
  if (id === "files") $("rail").append(el("span", null, "fill"))
  const b = button("", () => {
    if (id === "brand") return jump({ id: "", view: 0 })
    if (id === "files") {
      $("drawer").hidden = !$("drawer").hidden
      return
    }
    if (id === "read") return openReader()
    openIndex(id)
  })
  b.id = id === "brand" ? id : "nav-" + id
  b.title = headings[id]
  b.setAttribute("aria-label", b.title)
  svgNode(svgNode(b, "svg", { viewBox: "0 0 24 24", class: "icon" }), "path", { d: path })
  $("rail").append(b)
}
document.addEventListener("click", (e) => {
  if (!e.target.closest("#drawer,#nav-files")) $("drawer").hidden = true
})
for (const [i, n] of names.entries()) $("tabs").append(button(n, () => jump({ view: i })))
for (const [i, n] of axes.entries()) $("axis").add(new Option(n, i))
const expandedGroups = new Set()
function setup() {
  expandedGroups.clear()
  $("type").replaceChildren(new Option("全部类型", ""))
  for (const k of new Set([...graph.nodes.values()].map(typeOf)))
    $("type").add(new Option(labels[k] || k, k))
  $("axis").value = defaults[state.view]
  $("query").value = ""
  mode = "index"
  details = !!state.id
  $("side").hidden = innerWidth <= 850 && !details
}
function openIndex(id = "index") {
  mode = id
  details = false
  $("side").hidden = false
  $("query").value = ""
  $("type").value = ""
  if (mode === "learn") $("axis").value = 6
  if (mode === "index" && !locked) $("axis").value = state.axis ?? defaults[state.view]
  panel()
  if (mode === "find") $("query").focus()
}
function readingView(view = state.view) {
  return [2, 3, 5, 6, 7].includes(view)
}
function snapshot() {
  return {
    ...state,
    query: $("query").value,
    filterType: $("type").value,
    mode,
    directoryTop: $("directory").scrollTop,
    openBlocks: [...canvas.querySelectorAll("#article details")].map((d) => d.open),
    preview: details && state.view !== 3 && !!state.id,
    x: canvas.scrollLeft,
    y: canvas.scrollTop,
    axis: $("axis").value,
  }
}
function jump(changes) {
  const prev = snapshot()
  history.push(prev)
  const v = changes.view ?? state.view
  if (v !== state.view && innerWidth <= 850) $("side").hidden = true
  if (v !== state.view) {
    saved[state.view] = prev
    state = {
      ...(saved[v] ?? initial(v)),
      id: state.id,
      depth: state.depth,
      raw: state.raw,
      ...changes,
    }
    if (!locked) $("axis").value = v === 3 ? prev.axis : (state.axis ?? defaults[v])
    state.restore = true
    if (state.id !== saved[v]?.id) {
      state.x = state.y = state.page = state.scale = 0
      state.expanded = []
    }
  } else state = { ...state, scale: 0, x: 0, y: 0, page: 0, expanded: [], ...changes }
  if (v === 7) {
    details = false
    if (prev.view !== 7 && state.id !== saved[7]?.id) state.systemRow = undefined
  }
  if (v === 6) {
    if (prev.id !== state.id || (prev.view !== 6 && saved[6]?.id !== state.id)) {
      state.near = state.end = ""
      state.startTop = true
    }
    details = false
  }
  if (v === 3) {
    if (prev.id !== state.id || Object.hasOwn(changes, "article")) {
      state.article = changes.article
      state.openBlocks = []
      state.sample = 0
      state.tensor = undefined
      state.trace = undefined
      state.showShapes = undefined
      state.flowOpen = false
      state.startTop = true
      state.y = 0
    }
    if (prev.id !== state.id && changes.question === undefined) state.question = undefined
  }
  if (v === 0) {
    if (!state.scale) {
      state.cx = state.cy = 0
      state.locate = !!state.id
    }
    if (changes.locate) state.locate = changes.locate
  }
  if (!state.id || v === 3) {
    details = false
  }
  render()
}
function focus(id, fromMap = false) {
  if (!node(id)) return
  if (state.view === 7 && isLesson(id)) {
    if (innerWidth <= 850) $("side").hidden = true
    return jump({ id, systemRow: undefined, startTop: true })
  }
  if (state.view === 6 && isLesson(id)) {
    if (innerWidth <= 850) $("side").hidden = true
    return jump({ id, near: "", end: "", startTop: true })
  }
  if ((state.view === 0 || state.view === 3) && isLesson(id) && graph.pages.has(id))
    return readNode(id)
  recent = [id, ...recent.filter((x) => x !== id)].slice(0, 50)
  details = true
  $("side").hidden = false
  const n = node(id)
  const own = n.kind === "task" || n.kind === "domain"
  const view = own && ![3, 4].includes(state.view) ? 0 : state.view
  const preserve = view === state.view && [2, 4, 5].includes(view)
  jump({
    id,
    view,
    single: true,
    task: view === 4 && n.kind === "task" ? id : preserve ? state.task : "",
    ...(preserve ? { page: state.page, scale: state.scale } : {}),
    ...(view === 0 && state.view === 0
      ? {
          scale: fromMap ? state.scale : 0,
          locate: fromMap && own ? "animate" : !fromMap,
          layer:
            n.kind === "task"
              ? "task"
              : n.kind === "domain" || !n.taskIds?.length
                ? ""
                : state.layer,
        }
      : {}),
  })
  if (innerWidth <= 850) $("side").hidden = view === 3
  $("detail").scrollTop = 0
}
$("back").onclick = () => {
  const prior = history.pop()
  if (!prior) return
  state = prior
  mode = prior.mode
  $("query").value = prior.query
  $("type").value = prior.filterType
  state.restore = true
  if (!locked) $("axis").value = prior.axis
  details = state.preview ?? (!!state.id && state.view !== 3)
  if (innerWidth <= 850) $("side").hidden = !details
  render()
  $("directory").scrollTop = prior.directoryTop
}
$("hide").onclick = () => ($("side").hidden = true)
$("axis").onchange = () => {
  state.axis = $("axis").value
  mode = "index"
  panel()
}
$("lock").onclick = () => {
  locked = !locked
  panel()
}
$("collapse").onclick = () => {
  expandedGroups.clear()
  for (const d of $("results").querySelectorAll("details")) d.open = false
}
function item(id, caption) {
  const b = button(name(id), () => focus(id), "item" + (id === state.id ? " active" : ""))
  b.dataset.symbol = symbol(node(id))
  b.title = id
  if (caption !== false)
    b.append(el("small", caption ?? [kind(node(id)), id, labels[node(id).status]].join(" · ")))
  return b
}
const isLesson = (id) =>
  node(id)?.table === "concepts" && !["domain", "task"].includes(node(id).kind)
function questions() {
  return (graph.v3?.paths.reading_sequences ?? []).filter(
    (q) => q.topic && q.nodes.some((id) => graph.pages.has(id)),
  )
}
function questionList(list, query) {
  const { text, matches } = query
  const rows = questions().filter(
    (row) =>
      !text || matches(row.topic) || row.nodes.some((id) => matches(graph.search.get(id) ?? "")),
  )
  if (!rows.length) return
  const box = el("details", null, "questions")
  box.open =
    (!text && $("axis").value === "6") || (text && ![...graph.search.values()].some(matches))
  box.append(el("summary", "按问题探索 · " + rows.length))
  for (const row of rows) {
    const start = row.nodes.find((id) => graph.pages.has(id))
    box.append(button(row.topic, () => readNode(start, undefined, row.topic), "question"))
  }
  list.append(box)
}
function search() {
  const query = mapQuery($("query").value)
  const q = query.text,
    t = $("type").value
  const list = $("results")
  list.replaceChildren()
  const axis = +$("axis").value
  let ids = mode === "fav" ? favorites : mode === "recent" ? recent : [...graph.nodes.keys()]
  const ranks = new Map()
  const matches = []
  ids = ids.filter((id) => {
    if (!node(id) || (t && typeOf(node(id)) !== t)) return false
    if (!q) return true
    const title = graph.search.get(id)
    const matched = query.matches(title)
    if (!isLesson(id)) return matched
    for (const page of graph.pages.get(id) ?? [])
      if (page.title !== name(id) && query.matches(page.title)) matches.push([id, page])
    const exact = query.exact(id, node(id))
    if (matched || exact) {
      ranks.set(id, exact ? 0 : 1)
      return true
    }
    if (!query.matches(title + " " + (node(id).definition ?? ""))) return false
    ranks.set(id, 2)
    return true
  })
  if (q) ids.sort((a, b) => (ranks.get(a) ?? 4) - (ranks.get(b) ?? 4))
  if (!t && !["fav", "recent"].includes(mode)) questionList(list, query)
  if (q || t || ["fav", "recent", "find"].includes(mode)) {
    if (matches.length) {
      const box = el("details", null, "questions")
      box.open = !ids.some(isLesson)
      const pages = new Map(matches.map(([id, a]) => [a.slug, { id, a }]))
      box.append(el("summary", "匹配的文章 · " + pages.size))
      for (const { id, a } of pages.values())
        box.append(button(a.title, () => readNode(id, a.slug), "question"))
      list.append(box)
    }
    if (ids.length || !list.childElementCount) list.append(el("small", ids.length + " 项结果"))
    paginate(list, ids, (id) => item(id))
    return
  }
  const sections = new Map()
  function add(title, id) {
    if (!sections.has(title)) sections.set(title, new Set())
    if (id) sections.get(title).add(id)
  }
  if (axis === 0 || axis === 1) {
    const groups = ids.filter((id) => node(id).kind === (axis === 0 ? "domain" : "task"))
    for (const id of groups) {
      add(id)
      for (const entry of graph.groups.get(id) ?? []) add(id, entry)
    }
    for (const id of ids)
      if (
        !node(id)[axis ? "taskIds" : "domainIds"]?.length &&
        !["task", "domain"].includes(node(id).kind) &&
        node(id).table !== "sources"
      )
        add(null, id)
  } else if (axis === 6) {
    for (const id of targets) add("目标", id)
    for (const id of ids) if (progress.get(id)) add("已掌握 L" + progress.get(id), id)
    for (const p of graph.v3?.paths.reading_sequences ?? [])
      if (!p.nodes.some((id) => graph.pages.has(id))) for (const id of p.nodes) add(p.topic, id)
  } else
    for (const id of ids) {
      const n = node(id)
      if (
        axis === 2 ||
        (axis === 4 &&
          (["models", "projects"].includes(n.table) ||
            ["model_case", "architecture"].includes(n.kind)))
      )
        add(kind(n), id)
      if (axis === 3) {
        const links = out(id).filter((e) => e.type === "extends")
        for (const e of links) {
          add(name(e.to), id)
          add(name(e.to), e.to)
        }
        if (
          !links.length &&
          n.table !== "sources" &&
          !incoming(id).some((e) => e.type === "extends")
        )
          add("未归入当前路线", id)
      }
      if (axis === 5) {
        if (n.table === "institutions") add(name(id), id)
        for (const org of affiliations(n)) add(name(org), id)
      }
    }
  if (sections.size) list.append(el("small", axes[axis] + "　/　" + sections.size + " 组"))
  function group(parent, title, members, root, branch = false) {
    const box = el("details"),
      sum = el("summary", title)
    sum.append(el("small", members.length))
    box.append(sum)
    parent.append(box)
    const cacheKey = JSON.stringify([axis, parent.dataset.group, title, root])
    box.ontoggle = () => {
      if (!box.isConnected) return
      if (box.open) expandedGroups.add(cacheKey)
      else expandedGroups.delete(cacheKey)
      if (!box.open || box.childElementCount > 1) return
      const sub = el("div")
      sub.dataset.group = cacheKey
      box.append(sub)
      if (root) sub.append(item(root, "在地图中定位"))
      if (branch && members.some((id) => node(id).branch)) {
        const byBranch = Map.groupBy(members, (id) => node(id).branch || "其他")
        for (const [b, a] of byBranch) group(sub, b, a)
      } else paginate(sub, members, (id) => item(id, false))
    }
    if (
      expandedGroups.has(cacheKey) ||
      root === state.id ||
      (members.includes(state.id) && members.length < 120)
    )
      box.open = true
  }
  for (const [key, set] of sections) {
    const root = axis <= 1 ? key : null
    group(list, root ? name(root) : (key ?? "未分类"), [...set], root, axis === 0)
  }
  if (!sections.size && !list.querySelector(".questions"))
    list.append(el("p", "当前没有对应条目。试试搜索或切换索引。", "muted"))
}
function affiliations(n) {
  const set = new Set(
    [n, ...(Array.isArray(n.authors) ? n.authors : [])].flatMap((a) => a?.institutionIds ?? []),
  )
  const linked = incoming(n.id)
  for (const id of [
    n.id,
    ...linked.filter((e) => ["project", "documented_by"].includes(e.type)).map((e) => e.from),
  ])
    for (const edge of out(id)) if (edge.type === "associated_with") set.add(edge.to)
  return set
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
$("query").oninput = () => {
  details = false
  panel()
}
$("query").onkeydown = (event) => {
  if (event.key !== "Enter" || event.isComposing || !event.target.value.trim()) return
  const first = $("results").querySelector(".item")
  if (first && isLesson(first.title)) {
    event.preventDefault()
    first.click()
  }
}
$("type").onchange = search
const subfields = {
  definition_en: "英文释义",
  notes: "使用说明",
  source_constraint_or_parameter: "参数与限制",
  upstream_example: "上游示例",
  suggested_baseline: "对照基线",
  controls: "控制变量",
  metrics: "评估指标",
  note: "说明",
  inputs: "输入",
  outputs: "输出",
  mechanism: "机制",
  verification: "验证",
  alternative: "对照",
  formula: "公式",
  pseudocode: "伪代码",
  signature: "签名",
  description: "说明",
  parameters: "参数",
  returns: "返回",
  level: "等级",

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
      .filter(([k]) => k !== "minutes")
      .map(([k, x]) => (subfields[k] ?? k) + " · " + formatValue(x))
      .join("　")
  return String(v ?? "未知")
}

Object.assign(fields, {
  branch: "细分",
  track: "阅读用途",
  review: "原始审校说明",
  study: "研究卡",
  deep: "深入理解",
  implementation: "实现定位",
  validation: "验证方法",
  contribution: "贡献",
  limitation: "限制",
  study_design: "建议复测",
  checked: "资料检查日",
  check: "定位说明",
  code: "代码",
  weights: "权重",
  training: "训练代码",
  dataset: "数据集",
  license_hint: "许可线索",
  license_record: "许可记录",
  org_label: "署名",
  release: "发布信息",
  as_of: "汇编日期",
  path: "文件",
  symbol: "符号",
  line: "行号",
  sha256: "SHA256",
  hash_scope: "摘要范围",
})
function primaryPage(articles, id) {
  return articles.find((a) => a.title === name(id)) ?? articles[0]
}
function readNode(id, article, question) {
  if (!node(id)) return notice("请先选择要阅读的对象")
  if (
    state.view === 3 &&
    id === state.id &&
    !article &&
    state.question === question &&
    state.article === primaryPage(graph.pages.get(id) ?? [], id)?.slug
  ) {
    canvas.scrollTop = 0
    return
  }
  recent = [id, ...recent.filter((x) => x !== id)].slice(0, 50)
  jump({
    view: 3,
    id,
    article,
    question,
    x: 0,
    y: 0,
    scale: 0,
    layer: "",
    expanded: [],
    list: false,
  })
  if (innerWidth <= 850) $("side").hidden = true
  canvas.focus({ preventScroll: true })
}
function openReader() {
  readNode(state.id)
}
function studySection(box, title, values) {
  if (typeof values !== "object" || Array.isArray(values)) {
    box.append(el("h3", title), el("p", formatValue(values)))
    return
  }
  const fields = Object.entries(values).filter(
    ([, v]) => v != null && v !== "" && (!Array.isArray(v) || v.length),
  )
  if (!fields.length) return
  box.append(el("h3", title))
  const block = el("dl", null, "study-fields")
  for (const [key, value] of fields) {
    const line = el("dd")
    if (["signature", "pseudocode", "formula", "upstream_example"].includes(key))
      line.append(el("pre", formatValue(value)))
    else line.textContent = formatValue(value)
    block.append(el("dt", subfields[key] ?? key), line)
  }
  box.append(block)
}
function articleURL(article) {
  return "./" + article.slug.split("/").map(encodeURIComponent).join("/") + ".html"
}
function compare(n) {
  const adjacent = [...out(n.id), ...incoming(n.id)].filter((e) => e.type === "compares_with")
  const order = new Set(adjacent.flatMap((e) => [e.from, e.to]))
  const peers = new Set(
    questions()
      .filter((q) => q.nodes.includes(n.id))
      .flatMap((q) => q.nodes),
  )
  function score(x) {
    return (order.has(x.id) ? 8 : 0) + (peers.has(x.id) ? 2 : 0) + (x.targetSource ? 1 : 0)
  }
  const choices = [...graph.nodes.values()]
    .filter((x) => x.id !== n.id && isLesson(x.id) && x.definition)
    .sort((a, b) => score(b) - score(a) || a.title.localeCompare(b.title, "zh"))
  showComparison(n, choices, readNode, { el, button, select, formatValue, node, adjacent })
}
let refreshBody, readingRequest
function readArticles(box, articles) {
  const controls = el("div", null, "reading-links")
  const open = el("a", "独立打开 ↗")
  open.target = "_blank"
  open.rel = "noopener"
  const slot = el("section", null, "prose")
  const status = el("p", "加载正文…", "muted")
  status.setAttribute("role", "status")
  slot.append(status)
  const primary = primaryPage(articles, state.id)
  const current = articles.find((a) => a.slug === state.article) ?? primary
  state.article = current.slug
  let resumeY = state.startTop ? 0 : state.y
  let blocks = state.openBlocks
  state.openBlocks = undefined
  async function show(slug) {
    const article = articles.find((a) => a.slug === slug)
    state.article = slug
    if (library) {
      open.href = "#"
      open.textContent = "单篇阅读"
      open.onclick = (event) => {
        event.preventDefault()
        library.open(article.slug)
      }
    } else open.href = articleURL(article)
    readingRequest?.abort()
    const request = (readingRequest = new AbortController())
    try {
      const body = await articleBody(article, open.href, !!config.wsPort, request.signal, library)
      if (request.signal.aborted || !box.isConnected) return
      connectReading(
        body,
        graph.pages,
        (id, slug) => readNode(id, slug, state.question),
        state.id,
        node,
      )
      const lab = node(state.id)?.experiment
      if (
        article === primary &&
        Array.isArray(lab?.cases) &&
        lab.cases.length &&
        lab.cases.every((c) => c?.label && c.result && c.why)
      ) {
        const start = body.querySelector("p")
        if (start) start.after(experiment(lab, state, { el, button }))
        else body.prepend(experiment(lab, state, { el, button }))
      }
      if (article === primary && node(state.id)?.calculator === "attention") {
        const lab = attentionLab(state, { el, select, button })
        const anchor = body.querySelector(".experiment") ?? body.querySelector("p")
        if (anchor) anchor.after(lab)
        else body.prepend(lab)
      }
      if (
        article === primary &&
        (node(state.id).inputs || (node(state.id).quiz?.answer && !node(state.id).quiz.options))
      ) {
        const first = body.querySelector("p")
        const guide = studyGuide(node(state.id), { el })
        if (first) first.after(guide)
        else body.prepend(guide)
      }
      slot.replaceChildren(body)
      const normalized = body.textContent.replace(/\s+/g, "")
      for (const section of box.querySelectorAll(".supplement")) {
        const values = [...section.querySelectorAll("dd,p")]
        section.hidden = values.every((v) => normalized.includes(v.textContent.replace(/\s+/g, "")))
      }
    } catch {
      if (request.signal.aborted || !box.isConnected) return
      slot.replaceChildren(
        el("p", "正文加载失败，可重试或独立打开原文。"),
        button("重试", () => show(slug)),
      )
    }
    box.dispatchEvent(new Event("chapters"))
    if (!request.signal.aborted) {
      if (blocks)
        box.querySelectorAll("details").forEach((d, i) => {
          if (i < blocks.length) d.open = blocks[i]
        })
      canvas.scrollTop = resumeY
    }
  }
  refreshBody = () => {
    resumeY = canvas.scrollTop
    blocks = [...box.querySelectorAll("details")].map((d) => d.open)
    return show(state.article)
  }
  if (articles.length > 1)
    controls.append(
      select(
        "选择正文",
        articles.map((a) => [
          a.slug,
          a === primary && a.title === node(state.id).title
            ? "正文及关联文章 · " + articles.length
            : a.title,
        ]),
        current.slug,
        (slug) => readNode(state.id, slug, state.question),
      ),
    )
  else if (current.title !== node(state.id).title) controls.append(el("strong", current.title))
  controls.append(open)
  box.append(controls, slot)
  show(state.article)
}
function detail(box, full = false) {
  const id = state.id,
    n = node(id)
  box.replaceChildren()
  if (!n) return
  if (!full)
    box.append(
      button("← 返回索引", () => {
        details = false
        panel()
      }),
    )
  if (full) {
    const trail = el("nav", null, "crumbs")
    trail.setAttribute("aria-label", "阅读轨迹")
    for (let i = history.length - 1; i >= 0 && trail.childElementCount < 4; i--) {
      const previous = history[i]
      if (previous.view !== 3 || !previous.id || previous.id === id) continue
      const b = button(name(previous.id), () => {
        history.length = i + 1
        $("back").click()
      })
      b.title = "回到 " + name(previous.id)
      trail.prepend(b)
    }
    if (trail.childElementCount) box.append(trail)
  }
  const crumb = (n.domainIds ?? []).map(name).join(" / ")
  box.append(
    el("small", [crumb, kind(n), labels[n.status]].filter(Boolean).join("  /  ")),
    el("h2", n.title),
  )
  const articles = graph.pages.get(id) ?? []
  const reading = full && articles.length > 0
  if (reading && n.titleEn && n.titleEn !== n.title && n.titleEn.length < 42)
    box.querySelector("h2").append(el("span", n.titleEn, "term-en"))
  if (!reading && n.titleEn && n.titleEn !== n.title) box.append(el("small", n.titleEn))
  if (!reading && n.definition) box.append(el("p", n.definition))
  if (!full) box.append(button("展开阅读", openReader, "primary"))
  {
    const tools = el("div", null, "tools")
    tools.append(
      button(favorites.includes(id) ? "取消收藏" : "收藏", () => {
        favorites = favorites.includes(id) ? favorites.filter((x) => x !== id) : [id, ...favorites]
        if (full) render()
        else panel()
        save()
      }),
      button(targets.includes(id) ? "移出目标" : "加入目标", () => {
        if (targets.includes(id)) targets = targets.filter((x) => x !== id)
        else if (targets.length < 3) targets.push(id)
        else return notice("最多选择三个目标")
        render()
      }),
      button("查看前置", () => jump({ view: 1, single: true })),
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
    if (
      reading &&
      isLesson(id) &&
      n.definition &&
      [...graph.nodes.values()].some((x) => x !== n && isLesson(x.id) && x.definition)
    )
      tools.prepend(button("概念对照", () => compare(n), "compare"))
    if (isLesson(id))
      tools.prepend(
        button(
          "关系探索",
          () => jump({ view: 6, id, end: "", near: "", startTop: true }),
          "compare",
        ),
      )
    box.append(tools)
  }
  const info = el("details", null, "record-info")
  info.append(el("summary", "资料信息与版本"))
  if (reading && n.titleEn && n.titleEn !== n.title) info.append(el("p", "英文名 · " + n.titleEn))
  const records = full ? info : box
  if (full) {
    if (reading) {
      const q = state.question && questions().find((q) => q.topic === state.question)
      if (q) {
        const route = el("details", null, "context")
        route.open = innerWidth > 650
        route.append(el("summary", q.topic))
        if (q.hint) route.append(el("p", q.hint))
        for (const next of q.nodes)
          if (node(next)) {
            const b = button(name(next), () => readNode(next, undefined, q.topic))
            b.setAttribute("aria-current", next === id)
            route.append(b)
          }
        box.append(route)
      }
      readArticles(box, articles)
    } else box.append(el("p", "尚未关联正文，以下为已有学习资料。", "muted"))
    for (const [key, title] of [
      ["study", "工作机制"],
      ["deep", "计算与验证"],
      ["implementation", "实现细节"],
      ["study_design", "建议的复测方案"],
    ]) {
      if (!n[key]) continue
      const section = el("section", null, "supplement")
      studySection(section, title, n[key])
      box.append(section)
    }
  }
  function link(title, href) {
    const a = el("a", title)
    a.href = href
    records.append(a)
  }
  if (!full)
    for (const a of articles) {
      if (library) records.append(button("阅读 · " + a.title, () => readNode(id, a.slug)))
      else link("阅读 · " + a.title, articleURL(a))
    }
  for (const url of [n.url, n.repository])
    if (typeof url === "string" && /^https?:\/\//i.test(url) && URL.canParse(url)) link(url, url)
  if (n.url && !/^https?:\/\//i.test(n.url)) records.append(el("p", "本机资料 · " + n.url))
  if (n.candidate_source_link) records.append(el("p", "待核地址 · " + n.candidate_source_link))
  const priority = {
    domain: ["problem", "principle"],
    concept: ["definition", "problem", "principle"],
    model_case: ["study", "deep"],
    dataset_case: ["example", "failure"],
    method: ["implementation", "example"],
    projects: ["entrypoint", "revision", "license"],
    papers: ["authors", "publishedAt", "baseline", "findings"],
    repository: ["code", "weights", "training", "dataset", "license_hint"],
    software_release: ["version", "license_record"],
    institutions: ["aliases"],
    math: ["symbols", "application", "formula"],
    algorithm: ["inputs", "outputs", "steps"],
    architecture: ["core", "principle"],
    engineering: ["resourceCost", "diagnostics"],
    training: ["targetSource", "parameterUpdate"],
    paper: ["authors", "publishedAt", "baseline", "findings"],
    models: ["version", "openness"],
    research_result: ["contribution", "limitation"],
    dataset: ["license", "version"],
    benchmark: ["conditions", "validation"],
    task: ["problem", "validation"],
  }
  const keys = new Set([
    ...(priority[typeOf(n)] ?? []),
    "problem",
    "principle",
    "example",
    "failure",
    "study",
    "review",
    ...Object.keys(fields),
  ])
  let count = 0
  for (const k of keys) {
    const v = n[k]
    if (
      ["definition", "titleEn"].includes(k) ||
      v == null ||
      v === "" ||
      (Array.isArray(v) && !v.length)
    )
      continue
    if (full && ["study", "deep", "implementation", "study_design"].includes(k)) continue
    if (full) {
      if (
        [
          "problem",
          "principle",
          "example",
          "failure",
          "inputs",
          "outputs",
          "steps",
          "formula",
          "application",
          "symbols",
          "core",
          "validation",
          "findings",
          "contribution",
          "limitation",
          "limitations",
          "baseline",
          "targetSource",
          "parameterUpdate",
          "resourceCost",
          "diagnostics",
          "shapes",
          "conditions",
          "change",
          "learning",
        ].includes(k)
      ) {
        if (reading) continue
      } else {
        info.append(el("p", (fields[k] ?? k) + " · " + formatValue(v)))
        continue
      }
    }
    if (!full && count++ >= 4) break
    box.append(el("h3", fields[k]))
    for (const value of Array.isArray(v) ? v : [v]) box.append(el("p", formatValue(value)))
  }
  if (full) {
    const children = graph.groups.get(id)
    if (children?.length) {
      box.append(el("h3", "收录条目 · " + children.length))
      paginate(box, children, (child) => item(child, kind(node(child))))
    }
  }
  if (!reading && n.quiz) {
    const d = el("details")
    box.append(el("h3", "自测"), el("p", n.quiz.question))
    if (n.quiz.options) for (const option of n.quiz.options) box.append(item(option, false))
    d.append(
      el("summary", "查看答案"),
      el("p", n.quiz.options ? name(n.quiz.answer) : n.quiz.answer),
    )
    if (n.quiz.explanation) d.append(el("p", n.quiz.explanation))
    box.append(d)
  }
  if (full && ["models", "repository", "model_case", "research_result"].includes(typeOf(n))) {
    info.append(el("h3", "开放状态"))
    for (const [key, title] of [
      ["paper", "论文"],
      ["trainingCode", "训练代码"],
      ["weights", "权重"],
      ["data", "训练数据"],
      ["license", "许可"],
    ]) {
      const value =
        n.openness?.[key] ?? n[{ trainingCode: "training", data: "dataset" }[key] ?? key]
      info.append(
        el("p", title + " · " + (value == null || value === "" ? "未知" : formatValue(value))),
      )
    }
  }
  if (full && info.childElementCount > 1) box.append(info)
  if (reading) {
    const more = el("details", null, "record-info")
    more.append(el("summary", "关系、分组与来源"))
    box.append(more)
    box = more
  }
  const sources = new Set(n.sourceIds)
  const groups = [...new Set([...(n.domainIds ?? []), ...(n.taskIds ?? []), ...affiliations(n)])]
  if (groups.length) box.append(el("h3", "相关入口"))
  for (const g of groups) box.append(item(g, false))
  const edges = [...out(id), ...incoming(id)]
  if (edges.length) {
    box.append(el("h3", state.raw ? "原始关系 · 含待核" : "已核关系"))
    paginate(
      box,
      edges.filter((edge) => !(edge.type === "reference" && sources.has(edge.to))),
      (edge) => {
        const forward = edge.from === id
        return item(
          forward ? edge.to : edge.from,
          (forward ? "→ " : "← ") +
            labels[edge.type] +
            " · " +
            labels[edge.status] +
            " · " +
            edge.reason,
        )
      },
    )
  }
  for (const edge of edges) for (const s of edge.sourceIds ?? []) sources.add(s)
  if (sources.size) box.append(el("h3", "资料与依据"))
  for (const s of sources) box.append(item(s))
}
function panel() {
  $("heading").textContent = details ? "条目速览" : headings[mode]
  $("lock").setAttribute("aria-pressed", locked)
  $("lock").textContent = locked ? "已锁定" : "锁定"
  for (const b of $("rail").children) b.classList.toggle("active", b.id === "nav-" + mode)
  $("directory").hidden = details
  $("detail").hidden = !details
  $("choices").replaceChildren()
  for (const id of targets)
    $("choices").append(
      button(
        name(id) + " ×",
        () => {
          targets = targets.filter((n) => n !== id)
          render()
        },
        "chip",
      ),
    )
  if (targets.length)
    $("choices").append(button("联合学习", () => jump({ view: 1, single: false }), "chip"))
  if (details) detail($("detail"))
  else search()
}
const canvas = $("canvas"),
  output = $("output"),
  filters = $("filters")
canvas.addEventListener("scroll", () => canvas.querySelector(".term-note")?.remove(), {
  passive: true,
})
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

let panorama
function resize(k, event) {
  if (panorama) return panorama.zoom(k, event)
  const svg = canvas.querySelector("svg[data-map]")
  if (!svg) return
  const old = state.scale || 1
  state.scale = Math.max(0.18, Math.min(3, k))
  const w = svg.viewBox.baseVal.width * state.scale
  svg.style.width = w + "px"
  svg.setAttribute("class", state.scale < 0.58 ? "far" : state.scale < 1.08 ? "near" : "close")
  $("zoom").textContent = Math.round(state.scale * 100) + "%"
  if (old !== state.scale)
    canvas.scrollTo(
      ((canvas.scrollLeft + canvas.clientWidth / 2) * state.scale) / old - canvas.clientWidth / 2,
      ((canvas.scrollTop + canvas.clientHeight / 2) * state.scale) / old - canvas.clientHeight / 2,
    )
}
$("plus").onclick = () => resize((state.scale || 1) * 1.25)
$("minus").onclick = () => resize(state.scale * 0.8)
$("zoom").title = "适应全图 / 恢复原始大小"
$("zoom").onclick = () => {
  if (panorama) return panorama.reset()
  const box = canvas.querySelector("svg[data-map]").viewBox.baseVal
  const fit = Math.min(canvas.clientWidth / box.width, canvas.clientHeight / box.height, 1)
  resize(Math.abs(state.scale - fit) < 0.01 ? 1 : fit)
}
$("reset").onclick = () =>
  jump({
    id: "",
    single: true,
    task: "",
    org: "",
    category: "",
    year: "",
    layer: "",
    track: "",
    lines: true,
  })
$("lines").onclick = () => {
  state.lines = !state.lines
  render()
}
$("list").onclick = () => {
  state.list = !state.list
  output.hidden = !state.list
  $("list").setAttribute("aria-pressed", state.list)
}
canvas.onwheel = (e) => {
  if (readingView()) return
  if (!e.ctrlKey && e.shiftKey) return
  e.preventDefault()
  resize((state.scale || 1) * (e.deltaY > 0 ? 0.9 : 1.11), e)
}
let drag = null,
  moved = false
canvas.onpointerdown = (e) => {
  if (readingView()) {
    moved = false
    return
  }
  if (e.button === 0) {
    moved = false
    drag = { x: e.clientX, y: e.clientY, left: canvas.scrollLeft, top: canvas.scrollTop }
  }
}
canvas.addEventListener(
  "click",
  (e) => {
    if (moved && e.detail) {
      e.stopPropagation()
      moved = false
    }
  },
  true,
)
for (const h of document.querySelectorAll(".handle"))
  h.onpointerdown = (e) => {
    drag = { pane: h.parentElement }
    e.preventDefault()
  }
window.onpointermove = (e) => {
  if (!drag) return
  if (drag.pane) {
    document.documentElement.style.setProperty(
      "--w",
      Math.max(245, Math.min(innerWidth * 0.55, e.clientX - 56)) + "px",
    )
    return
  }
  if (Math.hypot(drag.x - e.clientX, drag.y - e.clientY) > 4) moved = true
  if (moved && panorama) {
    panorama.pan(drag.x - e.clientX, drag.y - e.clientY)
    drag.x = e.clientX
    drag.y = e.clientY
    return
  }
  if (moved) canvas.scrollTo(drag.left + drag.x - e.clientX, drag.top + drag.y - e.clientY)
}
canvas.onkeydown = (e) => {
  if (!panorama) return
  const arrows = { ArrowUp: [0, -65], ArrowDown: [0, 65], ArrowLeft: [-65, 0], ArrowRight: [65, 0] }
  if (Object.hasOwn(arrows, e.key)) panorama.pan(...arrows[e.key])
  else if (e.key === "+" || e.key === "=") resize(state.scale * 1.25)
  else if (e.key === "-") resize(state.scale * 0.8)
  else return
  e.preventDefault()
}
window.onpointerup = window.onpointercancel = () => (drag = null)
document.onkeydown = (e) => {
  if (document.querySelector("dialog[open]")) return
  if (e.key === "/" && !e.target.closest("input,textarea,select")) {
    e.preventDefault()
    openIndex("find")
  }
  if (e.key === "Escape") {
    if ([3, 6, 7].includes(state.view) && history.length) $("back").click()
    else if (details) {
      details = false
      panel()
    } else $("side").hidden = true
  }
}
function render() {
  if (initialized) notice("")
  const n = graph.nodes.size
  const counts = new Map()
  for (const n of graph.nodes.values()) {
    const group =
      n.table === "sources"
        ? "来源"
        : n.table !== "concepts"
          ? "实体"
          : ["domain", "task"].includes(n.kind)
            ? "导航"
            : "学习节点"
    counts.set(group, (counts.get(group) ?? 0) + 1)
  }
  $("library").title = [...counts].map(([title, count]) => title + " " + count).join(" · ")
  $("library").textContent = graph.v3
    ? (counts.get("学习节点") ?? 0) +
      " 个知识点 · " +
      (counts.get("导航") ?? 0) +
      " 个入口" +
      (temporary ? " · 临时" : "")
    : (temporary ? "临时" : "本地") + " · 七表　" + n + " 项 / " + graph.edgeCount + " 已核关系"
  $("back").disabled = !history.length
  for (const [i, b] of [...$("tabs").children].entries())
    b.setAttribute("aria-pressed", i === state.view)
  const activeTab = $("tabs").children[state.view]
  if (
    activeTab.offsetLeft + activeTab.offsetWidth >
      $("tabs").parentElement.scrollLeft + $("tabs").parentElement.clientWidth ||
    activeTab.offsetLeft < $("tabs").parentElement.scrollLeft
  )
    activeTab.scrollIntoView({ block: "nearest", inline: "nearest" })
  $("lines").setAttribute("aria-pressed", state.lines)
  $("list").setAttribute("aria-pressed", state.list)
  panel()
  if (state.view === 3 && !state.restore && !state.startTop && $("article")) {
    state.y = canvas.scrollTop
    state.openBlocks = [...$("article").querySelectorAll("details")].map((d) => d.open)
  }
  const keepScroll = state.scale || (readingView() && !state.startTop)
  const x = keepScroll ? canvas.scrollLeft : 0,
    y = keepScroll ? canvas.scrollTop : 0
  canvas.classList.toggle("reading", readingView())
  for (const id of ["minus", "plus", "zoom", "reset", "lines", "list"]) $(id).hidden = readingView()
  canvas.setAttribute("aria-label", names[state.view])
  panorama?.destroy()
  panorama = null
  readingRequest?.abort()
  refreshBody = undefined
  canvas.replaceChildren()
  filters.replaceChildren()
  output.replaceChildren()
  output.hidden = true
  if (graph.v3 && state.view !== 7)
    filters.append(
      select(
        "关系范围",
        [
          ["raw", "原始关系 · 含待核"],
          ["verified", "仅已核关系"],
        ],
        state.raw ? "raw" : "verified",
        (v) => {
          state.raw = v === "raw"
          state.startTop = true
          state.page = 0
          render()
        },
      ),
    )
  $("legend").textContent = ""
  if (state.id && state.view >= 2 && ![3, 6, 7].includes(state.view)) {
    const b = button("◎ " + name(state.id), () => {
      details = true
      $("side").hidden = false
      panel()
    })
    b.title = "查看当前条目"
    b.className = "current"
    filters.append(b)
  }
  if (!n) empty("还没有知识数据", "从左下角临时加载 V3 数据、完整七表或已有索引。")
  else
    try {
      drawView({
        state,
        isLesson,
        detail,
        readNode,
        canvas,
        zoom: $("zoom"),
        mount(controller) {
          panorama = controller
        },
        explore(point, zoom) {
          jump({ id: "", scale: state.scale, destination: { x: point.x, y: point.y, zoom } })
        },
        graph,
        targets,
        progress,
        filters,
        output,
        svgMap,
        svgNode,
        interactive,
        node,
        name,
        kind,
        symbol,
        out,
        incoming,
        affiliations,
        el,
        item,
        button,
        select,
        empty,
        paginate,
        levelFilter,
        trail,
        focus,
        jump,
        render,
        legend: $("legend"),
        labels,
      })
    } catch (err) {
      notice(err.message)
      empty("无法绘制当前关系", "请检查原始输入或切换关系范围。")
    }
  $("list").disabled = !output.childElementCount
  output.hidden = !state.list || !output.childElementCount
  const svg = canvas.querySelector("svg[data-map]")
  for (const k of ["zoom", "plus", "minus", "lines"]) $(k).disabled = !svg
  state.startTop = false
  if (readingView()) {
    $("list").hidden = !output.childElementCount
    if (state.view === 3 && svg) $("lines").hidden = false
    canvas.scrollTo(state.restore ? state.x : x, state.restore ? state.y : y)
    state.restore = false
  } else if (panorama) {
    state.restore = false
    canvas.scrollTo(0, 0)
  } else if (svg) {
    const b = svg.viewBox.baseVal
    resize(
      state.scale ||
        Math.min(
          1.12,
          Math.max(0.66, Math.min(canvas.clientWidth / b.width, canvas.clientHeight / b.height)),
        ),
    )
    canvas.scrollTo(state.restore ? state.x : x, state.restore ? state.y : y)
    if (!state.restore && state.view === 1 && x === 0 && canvas.scrollWidth > canvas.clientWidth)
      canvas.scrollLeft = canvas.scrollWidth - canvas.clientWidth
    state.restore = false
  }
  save()
}
let initialized = false
try {
  const target = decodeURIComponent(location.hash.slice(1))
  if (node(target)) {
    state.id = target
    state.locate = true
  } else if (target) notice("未找到节点：" + target)
} catch {
  notice("节点地址编码无效")
}
setup()
render()

initialized = true

if (config.wsPort) watchPreview()
