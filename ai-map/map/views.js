export function drawView(ctx) {
  const {
    state: s,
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
    legend,
    labels,
  } = ctx
  const mint = "#77e2c1",
    blue = "#90b5fa",
    gold = "#e8b96a",
    gray = "#56707c"
  const all = [...graph.nodes.values()],
    chosen = node(s.id),
    v3 = graph.v3
  let svg, wire
  function board(w, h) {
    svg = svgMap(w, h)
    const defs = svgNode(svg, "defs", {})
    const marker = svgNode(defs, "marker", {
      id: "arrow",
      markerWidth: 8,
      markerHeight: 8,
      refX: 7,
      refY: 4,
      orient: "auto",
      markerUnits: "userSpaceOnUse",
    })
    svgNode(marker, "path", { d: "M0 0L8 4 0 8Z", fill: "#a9bdc7" })
    wire = svgNode(svg, "g", {})
  }
  function clip(t, width) {
    let str = "",
      length = 0
    for (const c of String(t ?? "")) {
      length += c.charCodeAt(0) > 255 ? 1 : 0.55
      if (length > width) return str + "…"
      str += c
    }
    return str
  }
  function text(x, y, value, cls = "", g = svg, attrs = {}) {
    return svgNode(g, "text", { x, y, class: cls, ...attrs }, value)
  }
  function path(d, color = gray, width = 1, dashed = false, arrow = false, title = "") {
    if (!s.lines) return
    const p = svgNode(wire, "path", {
      d,
      stroke: color,
      "stroke-width": width,
      fill: "none",
      "stroke-dasharray": dashed ? "5 5" : "none",
      "marker-end": arrow ? "url(#arrow)" : "none",
    })
    if (title) svgNode(p, "title", {}, title)
    return p
  }
  function link(a, b, c = gray, dash = false, why = "") {
    if (!a || !b) return
    const [x, y] = a,
      [u, v] = b
    const d = (u - x) * 0.52
    path(`M${x} ${y}C${x + d} ${y} ${u - d} ${v} ${u} ${v}`, c, 1.7, dash, true, why)
  }
  function card(id, x, y, sub = "", w = 198, custom = {}) {
    const n = node(id),
      active = custom.active ?? s.id === id,
      title = custom.title || name(id)
    const color = active ? mint : custom.color || gray
    const g = svgNode(svg, "g", { transform: `translate(${x},${y})` })
    svgNode(g, "rect", {
      class: "frame",
      width: w,
      height: 61,
      rx: 7,
      stroke: color,
      fill: active ? "#20443f" : "#1b282f",
    })
    text(12, 25, custom.icon || symbol(n), "", g, { style: "fill:" + color + ";font-size:17px" })
    text(34, 24, clip(title, (w - 55) / 14), "", g, { style: "font-weight:600" })
    text(34, 45, clip(sub || kind(n), (w - 48) / 12), "cap", g)
    if (custom.complete ?? progress.get(id)) text(w - 20, 24, "✓", "code", g)
    interactive(g, title + " · " + sub, custom.click || (() => focus(id)))
    return g
  }
  function page(list, size) {
    if (list.length <= size) return list
    const last = Math.ceil(list.length / size) - 1
    s.page = Math.min(s.page, last)
    for (const [label, step] of [
      ["‹", -1],
      ["›", 1],
    ]) {
      const b = button(label, () => {
        s.page += step
        s.scale = 0
        render()
      })
      b.disabled = step === 1 ? s.page === last : !s.page
      filters.append(b)
      if (step < 0) filters.append(el("small", s.page + 1 + " / " + (last + 1)))
    }
    return list.slice(s.page * size, (s.page + 1) * size)
  }
  function filter(key, title, options) {
    filters.append(
      select(title, [["", title], ...options], s[key] || "", (v) => {
        s[key] = v
        s.page = s.scale = 0
        render()
      }),
    )
  }
  function list(ids, title, caption) {
    output.append(el("h3", title + " · " + ids.length))
    paginate(output, ids, (id) => item(id, caption?.(id)))
  }
  function overview() {
    const domains = all.filter((n) => n.kind === "domain"),
      tasks = all.filter((n) => n.kind === "task")
    if (chosen) {
      filters.append(
        button("全部领域", () => jump({ id: "" })),
        el("small", clip(chosen.title, 22)),
      )
      const ids = new Set([
        ...(chosen.entry ?? []),
        ...(graph.groups.get(s.id) ?? []),
        ...(chosen.domainIds ?? []),
        ...(chosen.taskIds ?? []),
      ])
      const reasons = new Map()
      for (const e of [...out(s.id), ...incoming(s.id)]) {
        const id = e.from === s.id ? e.to : e.from
        ids.add(id)
        reasons.set(id, (e.from === s.id ? "→ " : "← ") + labels[e.type] + " · " + labels[e.status])
      }
      ids.delete(s.id)
      const visible = page([...ids], 12)
      board(1050, 650)
      card(s.id, 421, 291, kind(chosen), 208)
      if (!ids.size) text(411, 395, "未记录当前范围的关联", "cap")
      visible.forEach((id, i) => {
        const left = i % 2 === 0,
          x = left ? 45 : 764,
          y = 62 + Math.floor(i / 2) * 92
        card(id, x, y, reasons.get(id) || kind(node(id)), 240)
        const start = [left ? 421 : 629, 321],
          end = [left ? 285 : 764, y + 30]
        if (reasons.has(id))
          link(
            ...(reasons.get(id).startsWith("←") ? [end, start] : [start, end]),
            left ? blue : mint,
          )
        else
          path(
            `M${start}C${left ? 350 : 700} 321 ${left ? 350 : 700} ${y + 30} ${end}`,
            gray,
            1.5,
            true,
          )
      })
      list([...ids], "相邻条目", (id) => reasons.get(id) || kind(node(id)))
      legend.textContent = "虚线分组 · 箭头按原始关系方向"
      return
    }
    const mode = s.layer || "domain"
    filters.append(
      button(
        "全部领域",
        () => {
          s.layer = ""
          s.page = s.scale = 0
          render()
        },
        mode === "domain" ? "active" : "",
      ),
      button(
        "任务主线",
        () => {
          s.layer = "task"
          s.page = s.scale = 0
          render()
        },
        mode === "task" ? "active" : "",
      ),
    )
    const rows =
      mode === "task" ? tasks : domains.length ? domains : all.filter((n) => n.table !== "sources")
    if (!rows.length) return empty("暂无入口", "可从左侧索引选择已有记录。")
    const entries = page(rows, 24)
    const col = mode === "task" ? 2 : 4,
      h = Math.max(592, 150 + Math.ceil(entries.length / col) * 93)
    board(1090, h)
    text(36, 44, mode === "task" ? "EMBODIED  /  TASKS" : "ATLAS  /  OVERVIEW", "code")
    text(36, 82, mode === "task" ? "具身任务与能力" : "全领域知识地图", "", svg, {
      style: "font-size:25px;font-weight:600",
    })
    text(
      1050,
      76,
      rows.length +
        " 个入口  /  " +
        all.filter((n) => n.table === "concepts" && !["domain", "task"].includes(n.kind)).length +
        " 个学习节点",
      "cap",
      svg,
      { "text-anchor": "end" },
    )
    const pos = new Map(),
      connections = new Map(),
      hubs = new Map(),
      routes = []
    entries.forEach((n, i) => {
      const x = 36 + (i % col) * (1028 / col),
        y = 127 + Math.floor(i / col) * 93
      const count = graph.groups.get(n.id)?.length || 0
      pos.set(n.id, [x - 9, y + 30])
      const title =
        mode === "task"
          ? n.problem
          : n.branches
            ? Object.keys(n.branches).length + " 分支"
            : n.entry?.length + " 个推荐入口"
      const g = card(
        n.id,
        x + 6,
        y,
        count + " 项" + (n.entry || n.problem ? "  /  " + title : ""),
        mode === "task" ? 468 : 220,
        { icon: mode === "task" ? "◎" : "◈", color: "#476c70" },
      )
      hubs.set(n.id, g)
      svgNode(g, "circle", {
        cx: -15,
        cy: 30,
        r: 5,
        fill: "#132126",
        stroke: mint,
        "stroke-width": 2,
      })
      if (mode === "domain" && n.kind === "domain")
        text(9, 46, n.id.slice(0, 4), "sub", g, { style: "font:9px monospace;fill:" + mint })
    })
    if (mode === "domain") {
      for (const n of all)
        for (const edge of out(n.id)) {
          if (["reference", "implemented_in", "recommended"].includes(edge.type)) continue
          for (const a of n.domainIds ?? [])
            for (const b of node(edge.to).domainIds ?? []) {
              if (a === b || !pos.has(a) || !pos.has(b)) continue
              const key = JSON.stringify([a, b].sort())
              connections.set(key, (connections.get(key) || 0) + 1)
            }
        }
      for (const [pair, count] of [...connections].sort((a, b) => b[1] - a[1]).slice(0, 30)) {
        const [a, b] = JSON.parse(pair),
          [x, y] = pos.get(a),
          [u, v] = pos.get(b)
        const z = y + (y <= v ? 1 : -1) * (39 + (routes.length % 5) * 3)
        const route = path(
          `M${x} ${y}V${z}H${u}V${v}`,
          count >= 3 ? "#4e9988" : "#3d586a",
          count >= 3 ? 2 : 1,
          false,
          false,
          name(a) + " ↔ " + name(b) + " · " + count,
        )
        if (route) routes.push({ route, a, b, count })
      }
    }
    if (routes.length) {
      function highlight(id) {
        const neighbors = new Set([id])
        let total = 0
        for (const { route, a, b, count } of routes) {
          const active = id === a || id === b
          route.classList.toggle("dim", !!id && !active)
          route.classList.toggle("route-active", active)
          if (active) {
            neighbors.add(a)
            neighbors.add(b)
            total += count
          }
        }
        for (const [key, hub] of hubs) {
          hub.classList.toggle("dim", !!id && !neighbors.has(key))
          hub.classList.toggle("lit", !!id && neighbors.has(key))
        }
        legend.textContent = id
          ? name(id) + " · 图中关联 " + (neighbors.size - 1) + " 个方向 / " + total + " 条"
          : "跨领域连接 · 悬停查看关联 · 选择入口展开"
      }
      for (const [id, g] of hubs) {
        g.onmouseenter = g.onfocus = () => highlight(id)
        g.onmouseleave = g.onblur = () => highlight(null)
      }
    }
    list(
      rows.map((n) => n.id),
      "索引入口",
    )
    legend.textContent =
      mode === "task"
        ? "按任务展开 · 顺序不代表执行关系"
        : "跨领域连接 · 悬停查看关联 · 选择入口展开"
  }
  function learning() {
    levelFilter()
    const roots = s.single && s.id ? [s.id] : targets.length ? targets : s.id ? [s.id] : []
    if (!roots.length)
      return empty("选择学习目标", "从左侧搜索或选择一个目标。可加入多个目标，合并共同基础。")
    const plan = (s.raw ? graph.originalClosure : graph.closure)(roots, s.depth)
    const cols = [],
      rank = new Map(),
      recs = new Set(),
      edges = []
    for (const id of plan.ids) {
      let depth = 0
      for (const e of out(id)) {
        if (e.type === "recommended" && !plan.levels.has(e.to)) recs.add(e.to)
        if (e.type === "requires" && (e.level ?? 1) <= plan.levels.get(id) && rank.has(e.to)) {
          depth = Math.max(depth, rank.get(e.to) + 1)
          edges.push(e)
        }
      }
      rank.set(id, depth)
      ;(cols[depth] ??= []).push(id)
    }
    filters.append(
      el(
        "small",
        plan.ids.length -
          roots.length +
          " 个前置 · " +
          recs.size +
          " 个建议" +
          (s.raw ? " · 原始未分级" : ""),
      ),
    )
    const width = Math.max(880, cols.length * 262 + 50),
      height = Math.max(490, Math.max(...cols.map((c) => c.length)) * 88 + 174)
    board(width, height)
    text(34, 36, "LEARNING   /   " + roots.map(name).join("  +  "), "code")
    if (!edges.length) text(34, 65, "未记录当前范围的必修关系", "cap")
    const pos = new Map()
    const caption = (id) =>
      (s.raw ? "原始" : "L" + plan.levels.get(id)) +
      " · " +
      ((progress.get(id) || 0) >= plan.levels.get(id) ? "已掌握" : "待学习")
    cols.forEach((ids, i) => {
      const x = 35 + i * 262
      text(x, 103, i === cols.length - 1 ? "学习目标" : "前置层 " + (i + 1), "cap")
      ids.forEach((id, j) => {
        const y = 124 + (height - 140 - ids.length * 88) / 2 + j * 88
        card(id, x, y, caption(id), 197, {
          color: roots.includes(id) ? mint : gray,
          complete: (progress.get(id) || 0) >= plan.levels.get(id),
        })
        pos.set(id, [x, y + 30])
      })
    })
    for (const e of edges) {
      const [x, y] = pos.get(e.to)
      link([x + 197, y], pos.get(e.from), roots.includes(e.from) ? mint : blue, false, e.reason)
    }
    list(plan.ids, "学习顺序", (id) => caption(id) + " · " + trail(plan, id))
    if (recs.size) list([...recs], "建议补充")
    legend.textContent = "前置 → 目标 · 共同基础只计一次 · 建议见清单"
  }
  function evolution() {
    const events = new Map()
    for (const e of v3?.evolution ?? [])
      events.set(e.node, { id: e.node, ...e, date: e.date?.replaceAll("/", "-") || "" })
    for (const n of all)
      if (
        !events.has(n.id) &&
        (n.releasedAt ||
          (!v3 && n.publishedAt) ||
          [...out(n.id), ...incoming(n.id)].some((e) => e.type === "extends"))
      )
        events.set(n.id, { id: n.id, date: n.releasedAt || n.publishedAt || "" })
    const rows = [...events.values()].sort((a, b) =>
      (a.date || "9999").localeCompare(b.date || "9999"),
    )
    if (!rows.length) return empty("尚无时间线", "可记录发布日期或有依据的技术继承关系。")
    if (chosen && events.has(s.id))
      filters.append(
        button("定位所选年份", () => {
          s.page = Math.floor(rows.findIndex((r) => r.id === s.id) / 12)
          s.scale = 0
          render()
        }),
      )
    if (chosen && !events.has(s.id)) filters.append(el("small", "所选条目暂无演进记录"))
    const visible = page(rows, 12)
    board(1080, 645)
    text(32, 43, "HISTORY   /   技术演进", "code")
    const pos = new Map()
    visible.forEach((event, i) => {
      const x = 35 + 262 * (i % 4),
        y = 98 + Math.floor(i / 4) * 182
      text(x + 17, y, event.date || "日期未知", "cap")
      path(`M${x} ${y + 15}h245`, gray)
      svgNode(svg, "circle", { cx: x + 5, cy: y + 15, r: 4, fill: mint })
      card(event.id, x, y + 35, event.change || kind(node(event.id)), 225, { color: gray })
      pos.set(event.id, [x, y + 66])
      if (event.paper) {
        const g = svgNode(svg, "g", {})
        svgNode(g, "rect", { x, y: y + 101, width: 207, height: 27, fill: "transparent" })
        text(x, y + 120, "↗ " + clip(name(event.paper), 16), "cap", g)
        interactive(g, name(event.paper), () => focus(event.paper))
      }
    })
    for (const [id, [x, y]] of pos)
      for (const e of graph.outgoing.get(id) ?? [])
        if (e.type === "extends" && pos.has(e.to)) {
          const [u, v] = pos.get(e.to)
          path(`M${x + 110} ${y - 31}v-10H${u + 110}V${v - 31}`, blue, 2, false, true, e.reason)
        }
    if (s.raw)
      for (const e of graph.rawOut.values())
        for (const r of e)
          if (r.type === "extends" && r.status !== "verified")
            output.append(item(r.from, "待核继承 · " + name(r.to)))
    output.append(el("h3", "事件与限制"))
    for (const e of rows) {
      output.append(item(e.id, [e.date, e.change, e.question].filter(Boolean).join(" · ")))
      if (e.work) output.append(item(e.work, "研究成果"))
    }
    legend.textContent = "按记录日期排列 · 箭头仅指向已核前身"
  }
  function local(work) {
    const key = work ? "workflow" : "structure"
    const available = all.filter((n) => n[key])
    if (available.length)
      filters.append(
        select(
          work ? "工程对象" : "结构对象",
          [["", "选择对象"], ...available.map((n) => [n.id, n.title])],
          chosen?.[key] ? s.id : "",
          (v) => v && focus(v),
        ),
      )
    const graphData = chosen?.[key]
    if (!graphData) {
      if (work) return engineering()
      const info = chosen && { ...chosen, ...chosen.study }
      if (!chosen)
        return empty(
          "选择模型或架构",
          "从目录定位对象。当前有 " + available.length + " 项已记录模块结构。",
        )
      board(910, 460)
      text(40, 49, "STRUCTURE   /   " + clip(name(s.id), 32), "code")
      text(40, 99, "尚未记录模块连接", "", svg, { style: "font-size:23px" })
      text(40, 135, "以下为已有说明，不推断数据流或梯度。", "cap")
      let y = 178
      for (const [k, title] of [
        ["inputs", "输入"],
        ["outputs", "输出"],
        ["mechanism", "机制"],
        ["principle", "原理"],
        ["definition", "定义"],
      ])
        if (info[k]) {
          text(40, y, title, "code")
          text(106, y, clip(info[k], 49))
          y += 47
        }
      legend.textContent = "结构信息待补充"
      return
    }
    const parts = graphData.nodes
    if (!parts.length) return empty("尚未记录模块", "当前对象的局部图为空。")
    filter("layer", "全部流向", [
      ["data", "数据"],
      ["gradient", "梯度"],
      ["update", "更新"],
      ["control", "控制"],
    ])
    const open = new Set(s.expanded)
    const parent = (part) => parts.find((p) => p.key === part.parentKey)
    const visible = parts.filter((p) => {
      for (let a = parent(p); a; a = parent(a)) if (!open.has(a.key)) return false
      return true
    })
    const stages = [...new Set(visible.map((p) => p.stage || "未分阶段"))]
    const lanes = [...new Set(visible.map((p) => p.lane || "默认泳道"))]
    const pos = new Map(),
      points = new Map(),
      children = new Set(parts.map((p) => p.parentKey))
    let height = 94
    if (work) {
      for (const lane of lanes) {
        let rows = 1
        stages.forEach((stage, i) => {
          visible
            .filter((p) => (p.lane || "默认泳道") === lane && (p.stage || "未分阶段") === stage)
            .forEach((p, j) => {
              points.set(p, [145 + i * 270, height + j * 94])
              rows = Math.max(rows, j + 1)
            })
        })
        height += rows * 94 + 35
      }
    } else {
      const cols = []
      for (const p of visible) {
        let depth = 0
        for (let a = parent(p); a; a = parent(a)) depth++
        const col = children.size > 1 ? depth : visible.indexOf(p) % 3
        const row = cols[col] ?? 0
        cols[col] = row + 1
        points.set(p, [45 + col * 287, 100 + row * 110])
        height = Math.max(height, 232 + row * 110)
      }
    }
    board(Math.max(940, ...[...points.values()].map((p) => p[0] + 285)), Math.max(520, height))
    text(35, 39, (work ? "WORKFLOW" : "STRUCTURE") + "   /   " + chosen.title, "code")
    if (work) stages.forEach((a, i) => text(145 + i * 270, 72, a, "cap"))
    const seen = new Set()
    for (const [part, [x, y]] of points) {
      const lane = part.lane || "默认泳道"
      if (work && !seen.has(lane)) {
        text(19, y + 35, clip(lane, 8), "cap")
        seen.add(lane)
      }
      pos.set(part.key, [x, y])
      const nested = children.has(part.key)
      const id = part.refId || s.id
      const title = part.label || name(id)
      card(id, x, y, [part.key, part.shape, part.phase].filter(Boolean).join(" · "), 218, {
        active: false,
        title,
        icon: nested ? (open.has(part.key) ? "−" : "+") : "◇",
        click: () => {
          if (nested) {
            if (open.has(part.key)) open.delete(part.key)
            else open.add(part.key)
            s.expanded = [...open]
            render()
          } else if (part.refId) focus(id)
          else {
            output.hidden = false
            s.list = true
            output.prepend(el("p", title + " · " + part.key))
          }
        },
      })
      if (part.refId) output.append(item(id, title + " · " + part.key))
      else output.append(el("p", title + " · " + part.key))
    }
    const colors = { data: mint, gradient: blue, control: gray, update: gold }
    for (const e of graphData.edges) {
      if ((s.layer && s.layer !== e.type) || !pos.has(e.from) || !pos.has(e.to)) continue
      const [x, y] = pos.get(e.from),
        [u, v] = pos.get(e.to)
      const note = [e.from, e.fromPort, "→", e.to, e.toPort, e.type, e.shape, e.phase]
        .filter(Boolean)
        .join(" ")
      if (x === u)
        path(
          `M${x + 218} ${y + 19}C${x + 270} ${y - 10} ${x + 270} ${v + 60} ${u + 218} ${v + 41}`,
          colors[e.type],
          2,
          false,
          true,
          note,
        )
      else
        link(
          [x < u ? x + 218 : x, y + 30],
          [u > x ? u : u + 218, v + 30],
          colors[e.type],
          e.type === "gradient",
          note,
        )
      output.append(el("p", note))
    }
    legend.textContent = "绿 数据 · 蓝 梯度 · 黄 更新 · 灰 控制　 /　点击 + 展开"
  }
  function engineering() {
    const tasks = all.filter((n) => n.kind === "task")
    filter(
      "task",
      "全部任务",
      tasks.map((n) => [n.id, n.title]),
    )
    const groups = v3?.paths.training ?? []
    if (
      !groups.length &&
      !v3?.paths.systems?.length &&
      !v3?.paths.experiments?.length &&
      !v3?.paths.training_example?.length
    ) {
      const ids = all
        .filter((n) =>
          s.task
            ? n.taskIds?.includes(s.task)
            : ["training", "engineering", "algorithm", "task"].includes(n.kind),
        )
        .map((n) => n.id)
      if (!ids.length) return empty("暂无工程流程", "尚未记录步骤或任务关联。")
      board(1020, 620)
      text(40, 50, "已登记条目 · 尚无流程连线", "code")
      page(ids, 20).forEach((id, i) => card(id, 38 + (i % 4) * 240, 90 + Math.floor(i / 4) * 94))
      list(ids, "任务条目")
      return
    }
    filter("track", "训练检查点", [
      ["systems", "系统方案"],
      ["experiments", "对照实验"],
      ["training_example", "训练示例"],
    ])
    const rows = (s.track ? v3.paths[s.track] : groups)
      .map((p) => ({
        ...p,
        nodes: p.nodes.filter((id) => !s.task || node(id).taskIds?.includes(s.task)),
      }))
      .filter((p) => p.nodes.length)
    if (!rows.length) return empty("没有匹配的步骤", "此任务暂无对应记录，可切换任务或流程。")
    const w = Math.max(1100, 300 + Math.max(...rows.map((r) => r.nodes.length)) * 205)
    board(w, 100 + rows.length * 101)
    text(32, 42, "ENGINEERING   /   " + (s.track ? "专题流程" : "训练检查点"), "code")
    rows.forEach((p, i) => {
      const y = 83 + 101 * i,
        title = p.stage || p.style || p.task || p.title
      path("M30 " + (y - 15) + "H" + (w - 25), "#33474f")
      text(36, y + 20, String(i + 1).padStart(2, "0"), "code")
      text(74, y + 20, clip(title, 14))
      const note = p.check || p.interfaces || p.control || p.scope
      text(36, y + 48, clip(note, 18), "cap")
      output.append(el("h3", title))
      for (const [k, value] of Object.entries(p)) {
        if (["nodes", "stage", "style", "task", "title"].includes(k) || !value) continue
        output.append(
          el("p", k + " · " + (typeof value === "object" ? JSON.stringify(value) : value)),
        )
      }
      p.nodes.forEach((id, j) => card(id, 290 + j * 205, y, kind(node(id)), 181))
    })
    legend.textContent = "按原始阶段分组 · 不推断执行连线"
  }
  function frontier() {
    const dates = new Map(v3?.evolution.map((r) => [r.work, r.date?.replaceAll("/", "-") || ""]))
    const date = (n) => String(n.releasedAt || n.publishedAt || dates.get(n.id) || "")
    const orgs = all.filter((n) => n.table === "institutions")
    filter(
      "org",
      "全部机构",
      orgs.map((n) => [n.id, n.title]),
    )
    const records = all.filter((n) => ["projects", "models", "papers"].includes(n.table))
    const type = (n) => n.kind || n.table
    filter("category", "全部成果", [...new Map(records.map((n) => [type(n), kind(n)]))])
    const years = [...new Set(records.map((n) => date(n).slice(0, 4)).filter(Boolean))]
      .sort()
      .reverse()
    filter(
      "year",
      "全部年份",
      years.map((y) => [y, y]),
    )
    const rows = records
      .filter(
        (n) =>
          (!s.category || type(n) === s.category) &&
          date(n).startsWith(s.year) &&
          (!s.org || affiliations(n).has(s.org)),
      )
      .sort((a, b) => date(b).localeCompare(date(a)))
    if (!rows.length) return empty("没有匹配的研究成果", "可调整机构、类型或年份。")
    if (chosen) {
      const index = rows.findIndex((n) => n.id === s.id)
      if (index === -1) filters.append(el("small", "当前列表不含所选条目"))
      else if (Math.floor(index / 7) !== s.page)
        filters.append(
          button("定位条目", () => {
            s.page = Math.floor(index / 7)
            render()
          }),
        )
    }
    const batch = page(rows, 7)
    board(1070, 90 + batch.length * 95)
    for (const [x, title] of [
      [30, "记录日期"],
      [177, "成果与论文"],
      [580, "关联对象"],
      [836, "资料状态"],
    ])
      text(x, 44, title, "code")
    path("M130 72V" + (batch.length * 95 + 34), gray, 2)
    batch.forEach((n, i) => {
      const y = 72 + i * 95
      text(30, y + 35, date(n) || "日期未知", "cap")
      svgNode(svg, "circle", { cx: 130, cy: y + 30, r: 5, fill: mint })
      card(n.id, 175, y, kind(n), 348)
      const related = [...incoming(n.id), ...out(n.id)].filter((e) =>
        ["documented_by", "project", "implements", "proposes", "associated_with"].includes(e.type),
      )
      if (related.length) {
        const e = related[0],
          id = e.to === n.id ? e.from : e.to
        card(id, 580, y, labels[e.type] + " · " + labels[e.status], 214)
        link(
          ...(e.from === n.id
            ? [
                [523, y + 30],
                [580, y + 30],
              ]
            : [
                [580, y + 30],
                [523, y + 30],
              ]),
        )
      } else text(580, y + 36, "关联待补充", "cap")
      text(836, y + 28, labels[n.status], "cap")
      text(836, y + 48, clip([...affiliations(n)].map(name).join(" / ") || "机构未知", 15), "cap")
    })
    list(
      rows.map((n) => n.id),
      "研究成果",
      (id) => [date(node(id)), kind(node(id))].join(" · "),
    )
    legend.textContent = rows.length + " 项成果　·　阅读详情查看基线、限制与开放情况"
  }
  ;[overview, learning, evolution, () => local(false), () => local(true), frontier][s.view]()
}
