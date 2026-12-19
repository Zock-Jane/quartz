import { connections, systemView } from "./explore.js"
// World positions are independent of zoom, viewport and reading panels.
const overviewLayouts = new WeakMap()
function layoutOverview(graph, mode, raw) {
  if (!overviewLayouts.has(graph)) overviewLayouts.set(graph, new Map())
  const cache = overviewLayouts.get(graph)
  const key = mode + raw
  if (cache.has(key)) return cache.get(key)
  const links = raw ? graph.rawOut : graph.outgoing
  const reverse = raw ? graph.rawIn : graph.incoming
  const records = [...graph.nodes.values()].sort((a, b) => a.id.localeCompare(b.id))
  const roots = records.filter((n) => n.kind === mode)
  const points = new Map(),
    hubs = [],
    pairs = new Map(),
    cells = new Map()
  const members = new Map(),
    groups = new Map()
  let other
  const golden = Math.PI * (3 - Math.sqrt(5))
  function phase(id) {
    let hash = 0
    for (const c of id) hash = Math.imul(hash ^ c.codePointAt(0), 16777619)
    return ((hash >>> 0) / 4294967296) * Math.PI * 2
  }
  function hub(id, label) {
    const p = { id, label, level: 0, children: [], index: hubs.length }
    hubs.push(p)
    if (id) points.set(id, p)
    return p
  }
  for (const n of roots) hub(n.id, n.title)
  if (!roots.length && mode === "domain") other = hub(null, "未分类")
  for (const n of records) {
    if (points.has(n.id) || ["domain", "task"].includes(n.kind)) continue
    const parents = [...new Set(n[mode + "Ids"] ?? [])].map((id) => points.get(id)).filter(Boolean)
    if (!parents.length && (mode === "task" || (n.table !== "concepts" && roots.length))) continue
    if (!parents.length) parents.push((other ??= hub(null, "未分类")))
    members.set(n.id, parents)
    for (const parent of parents) parent.children.push(n.id)
  }
  function connect(a, b) {
    if (a === b) return
    if (a.index > b.index) [a, b] = [b, a]
    const k = a.index + ":" + b.index
    if (!pairs.has(k)) pairs.set(k, { a, b, weight: 0 })
    pairs.get(k).weight++
  }
  for (const [id, parents] of members) {
    for (const a of parents) {
      for (const b of parents) if (a.index < b.index) connect(a, b)
      for (const e of links.get(id) ?? []) {
        if (["reference", "implemented_in", "recommended"].includes(e.type)) continue
        for (const b of members.get(e.to) ?? []) connect(a, b)
      }
    }
  }
  const routes = [...pairs.values()].sort((a, b) => b.weight - a.weight)
  for (const p of hubs) {
    const a = p.index * golden,
      r = Math.sqrt(p.index) * 118
    p.x = Math.cos(a) * r * 1.45
    p.y = Math.sin(a) * r
  }
  // Relax only the small set of navigation anchors. Keep isolated hubs apart.
  for (let pass = 0; pass < 90; pass++) {
    for (const { a, b, weight } of routes) {
      const dx = b.x - a.x,
        dy = b.y - a.y
      const t =
        Math.max(0, 1 - 215 / Math.max(1, Math.hypot(dx, dy))) *
        Math.min(0.09, 0.025 * Math.log2(1 + weight))
      a.x += dx * t
      a.y += dy * t
      b.x -= dx * t
      b.y -= dy * t
    }
    for (let i = 0; i < hubs.length; i++)
      for (let j = 0; j < i; j++) {
        const a = hubs[i],
          b = hubs[j],
          dx = a.x - b.x,
          dy = a.y - b.y
        const distance = Math.hypot(dx / 226, dy / 142)
        if (distance >= 1) continue
        const t = ((1 - distance) * 0.52) / Math.max(distance, 0.0001)
        a.x += dx * t
        a.y += dy * t
        b.x -= dx * t
        b.y -= dy * t
      }
  }
  const mid = (arr) => (Math.min(...arr) + Math.max(...arr)) / 2
  const ox = mid(hubs.map((p) => p.x)),
    oy = mid(hubs.map((p) => p.y))
  function register(p) {
    const key = Math.floor(p.x / 80) + ":" + Math.floor(p.y / 80)
    if (!cells.has(key)) cells.set(key, [])
    cells.get(key).push(p)
    if (p.id) points.set(p.id, p)
  }
  for (const p of hubs) {
    p.x -= ox
    p.y -= oy
    register(p)
  }
  const width = Math.max(540, ...hubs.map((p) => Math.abs(p.x) * 2 + 240))
  const height = Math.max(380, ...hubs.map((p) => Math.abs(p.y) * 2 + 170))
  function place(id, label, level, parent, i, seed) {
    const radius = [0, 66, 86, 36, 29][level]
    const origin = phase(seed) + i * golden
    const spacing = [0, 44, 31, 14, 9][level]
    for (let attempt = 0; ; attempt++) {
      const r = radius * Math.sqrt(1 + i * 0.17 + attempt * 0.09)
      const a = origin + attempt * golden
      const x = parent.x + Math.cos(a) * r * 1.23,
        y = parent.y + Math.sin(a) * r * 0.83
      let close = false
      for (
        let u = Math.floor((x - spacing) / 80);
        u <= Math.floor((x + spacing) / 80) && !close;
        u++
      )
        for (let v = Math.floor((y - spacing) / 80); v <= Math.floor((y + spacing) / 80); v++)
          if (cells.get(u + ":" + v)?.some((p) => Math.hypot(p.x - x, p.y - y) < spacing)) {
            close = true
            break
          }
      if (close) continue
      const p = { id, label, level, parent, x, y, children: [] }
      register(p)
      return p
    }
  }
  for (const h of hubs) {
    const byBranch = new Map()
    for (const id of h.children) {
      const n = graph.nodes.get(id)
      const branch = n.branch || (h.id ? null : n.kind || n.table)
      if (!branch || branch === "主干") continue
      if (!byBranch.has(branch)) byBranch.set(branch, [])
      byBranch.get(branch).push(id)
    }
    let i = 0
    for (const [label, ids] of byBranch) {
      const p = place(null, label, 1, h, i++, h.id || "other")
      p.children = ids
      for (const id of ids) if (members.get(id)[0] === h) groups.set(id, p)
    }
  }
  const entries = new Set(roots.flatMap((n) => n.entry ?? []))
  const counts = new Map()
  function child(n, parent, level) {
    const i = counts.get(parent) ?? 0
    counts.set(parent, i + 1)
    return place(n.id, n.title, level, parent, i, parent.id || parent.label)
  }
  for (const level of [2, 3])
    for (const [id, parents] of members) {
      const n = graph.nodes.get(id)
      const early = entries.has(id) || n.intro || mode === "task"
      if (level !== (early ? 2 : 3)) continue
      child(n, groups.get(id) || parents[0], level)
    }
  // Research objects share identity even when several concepts cite them.
  function attach(n) {
    for (const e of [...(reverse.get(n.id) ?? []), ...(links.get(n.id) ?? [])]) {
      const parent = points.get(e.from === n.id ? e.to : e.from)
      if (parent) {
        child(n, parent, 4)
        return true
      }
    }
    return false
  }
  if (mode === "domain" && hubs.length) {
    let rest = records.filter((n) => !points.has(n.id) && n.kind !== "task")
    while (rest.length) {
      const next = rest.filter((n) => !attach(n))
      if (next.length === rest.length) break
      rest = next
    }
    for (const n of rest) child(n, hubs[0], 4).parent = null
  }
  const layout = { points, hubs, routes, cells, width, height }
  cache.set(key, layout)
  return layout
}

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
        if (s.view === 5) s.startTop = true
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
    const mode =
      chosen?.kind === "domain"
        ? "domain"
        : chosen?.kind === "task" || (s.layer === "task" && (!chosen || chosen.taskIds?.length))
          ? "task"
          : "domain"
    for (const [key, title] of [
      ["domain", "全部领域"],
      ["task", "任务主线"],
    ]) {
      filters.append(
        button(title, () => jump({ id: "", layer: key }), key === mode ? "active" : ""),
      )
    }
    const layout = layoutOverview(graph, mode, s.raw)
    const { points, hubs, routes, cells, width, height } = layout
    if (!hubs.length) return empty("暂无入口", "此范围尚未记录可用的导航节点。")
    const target = points.get(s.id)
    const near = new Map()
    if (target) {
      for (const id of target.children) near.set(id, "分组成员")
      for (const e of [...out(s.id), ...incoming(s.id)]) {
        const forward = e.from === s.id
        near.set(
          forward ? e.to : e.from,
          (forward ? "→ " : "← ") + labels[e.type] + " · " + labels[e.status],
        )
      }
      list([...near.keys()], "相邻条目", (id) => near.get(id))
    } else
      list(
        hubs.flatMap((p) => (p.id ? [p.id] : p.children)),
        "索引入口",
      )
    const layers = ["领域", "分支", "主干", "概念与方法", "研究资料"]
    if (mode === "task") layers[0] = "任务"
    const threshold = [1, 1.6, 2.3, 3, 6]
    const counter = el("small")
    filters.append(counter)
    const canvas = ctx.canvas
    const surface = svgMap(1, 1)
    surface.classList.add("panorama")
    let frame = 0,
      animation = 0
    const fit = () => Math.min(canvas.clientWidth / width, canvas.clientHeight / height) || 1
    const measure = document.createElement("canvas").getContext("2d")
    function paint() {
      frame = 0
      const w = canvas.clientWidth,
        h = canvas.clientHeight
      if (!w || !h) return
      const z = s.scale * fit(),
        cx = s.cx,
        cy = s.cy
      const level = threshold.findLastIndex((k) => s.scale >= k)
      const current =
        document.activeElement?.parentNode === surface ? document.activeElement.dataset.point : null
      surface.setAttribute("viewBox", `0 0 ${w} ${h}`)
      surface.replaceChildren()
      const wire = svgNode(surface, "g", { "pointer-events": "none" })
      const shown = new Map(),
        occupied = [],
        candidates = []
      const area = (((w + 300) / z) * (h + 180)) / z
      function collect(p) {
        if (p.level > level && p !== target && (!near.has(p.id) || near.get(p.id) === "分组成员"))
          return
        const x = w / 2 + (p.x - cx) * z,
          y = h / 2 + (p.y - cy) * z
        if (x < -145 || x > w + 145 || y < -80 || y > h + 80) return
        const active = p === target,
          related = near.has(p.id)
        const priority = active ? -3 : related && near.get(p.id) !== "分组成员" ? -2 : p.level
        candidates.push({ p, x, y, active, related, priority })
      }
      if (area > cells.size * 6400) {
        for (const bucket of cells.values()) for (const p of bucket) collect(p)
      } else {
        for (
          let u = Math.floor((cx - (w / 2 + 145) / z) / 80);
          u <= (cx + (w / 2 + 145) / z) / 80;
          u++
        )
          for (
            let v = Math.floor((cy - (h / 2 + 80) / z) / 80);
            v <= (cy + (h / 2 + 80) / z) / 80;
            v++
          )
            for (const p of cells.get(u + ":" + v) ?? []) collect(p)
      }
      candidates.sort((a, b) => a.priority - b.priority || a.p.x - b.p.x)
      const bins = new Map()
      let visible = 0
      for (const entry of candidates) {
        const { p, x, y, active, related } = entry
        const hub = p.level === 0
        const r = active ? 9 : hub ? 7 : p.level === 1 ? 5 : 4
        const bin = Math.floor(x / 34) + ":" + Math.floor(y / 27)
        const cluster = bins.get(bin)
        if (cluster && !active && !hub && (!related || near.get(p.id) === "分组成员")) {
          cluster.count++
          continue
        }
        entry.count = 1
        bins.set(bin, entry)
        shown.set(p, entry)
        if (x >= 0 && x <= w && y >= 0 && y <= h) visible++
        const title = clip(p.label, hub ? 16 : 13)
        const font = active ? 17 : hub ? 15 : 13
        measure.font = `600 ${font}px system-ui`
        const tw = Math.ceil(measure.measureText(title).width) + 10
        entry.tw = tw
        const lines = hub || p.level === 1 || active || s.scale >= 5
        const th = lines ? 42 : 23
        const left = x - r - 7 - tw,
          right = x + r + 7
        const options = [
          [right, y - th / 2],
          [left, y - th / 2],
          [x - tw / 2, y + r + 7],
          [x - tw / 2, y - r - 7 - th],
        ]
        const match = options.find(
          ([a, b]) =>
            a >= 1 &&
            b >= 1 &&
            a + tw < w &&
            b + th < h &&
            !occupied.some(([l, t, u, v]) => a < u && b < v && a + tw > l && b + th > t),
        )
        const pos =
          match ||
          (active
            ? [Math.max(0, Math.min(right, w - tw)), Math.max(0, Math.min(y - 12, h - th))]
            : null)
        if (pos) occupied.push([pos[0], pos[1], pos[0] + tw, pos[1] + th])
        entry.label = pos
        entry.title = title
        entry.font = font
        entry.r = r
        entry.lines = lines
        occupied.push([x - r - 2, y - r - 2, x + r + 2, y + r + 2])
      }
      function connect(a, b, color, weight, dash = false) {
        const start = shown.get(a),
          end = shown.get(b)
        if (!start || !end || a === b) return
        const { x, y } = start,
          dx = end.x - x,
          dy = end.y - y
        svgNode(wire, "path", {
          d: `M${x} ${y}q${dx * 0.5 - dy * 0.08} ${dy * 0.5 + dx * 0.08} ${dx} ${dy}`,
          fill: "none",
          stroke: color,
          "stroke-width": weight,
          "stroke-dasharray": dash ? "3 5" : "none",
        })
      }
      if (s.lines) {
        for (const { a, b, weight } of routes) {
          if (level < 2 || a === target || b === target)
            connect(
              a,
              b,
              weight > 2 ? "#417669" : "#334d58",
              Math.min(3, 0.65 + Math.log2(weight + 1) * 0.42),
            )
        }
        for (const p of shown.keys()) {
          if (p.level < 4 && p.parent) connect(p.parent, p, "#385059", 1, true)
          if (!p.id) continue
          for (const edge of out(p.id)) {
            const hot = edge.from === s.id || edge.to === s.id
            if (hot || level >= 3)
              connect(
                p,
                points.get(edge.to),
                hot ? mint : "#49616e",
                hot ? 1.7 : 1,
                edge.status !== "verified",
              )
          }
        }
      }
      let restore
      for (const entry of [...shown.values()].reverse()) {
        const { p, x, y, r, active, related, label, title, font, lines, count } = entry
        const key = p.id || JSON.stringify([p.parent?.id, p.label])
        const color =
          active || related || !p.level
            ? mint
            : p.level === 1
              ? gold
              : p.level === 4
                ? blue
                : "#aecbd4"
        const g = svgNode(surface, "g", {
          "data-point": key,
          class: "atlas-point",
          transform: `translate(${x} ${y})`,
        })
        if (active || p.level === 0) svgNode(g, "circle", { r: r + 7, fill: color, opacity: 0.12 })
        svgNode(g, "circle", { r: Math.max(12, r), fill: "transparent" })
        svgNode(g, "circle", {
          r,
          class: "frame",
          fill: active || p.level >= 2 ? color : "#142228",
          stroke: color,
          "stroke-width": 2,
        })
        if (label) {
          const a = label[0] - x + 5,
            b = label[1] - y + 16
          svgNode(g, "rect", {
            x: a - 4,
            y: b - 15,
            width: entry.tw,
            height: lines ? 38 : 21,
            fill: "transparent",
          })
          svgNode(
            g,
            "text",
            {
              x: a,
              y: b,
              style: `font-size:${font}px;font-weight:${active || !p.level ? 650 : 500};fill:${active ? mint : "#e1ecef"}`,
            },
            title,
          )
          if (lines) {
            const caption = p.level < 2 ? p.children.length + " 项" : kind(node(p.id))
            svgNode(g, "text", { x: a, y: b + 16, class: "cap" }, caption)
          }
        }
        if (count > 1) svgNode(g, "text", { x: -9, y: -9, class: "code" }, "+" + (count - 1))
        const subtitle = p.id ? kind(node(p.id)) : "分支"
        interactive(
          g,
          p.label + " · " + subtitle + (count > 1 ? " · 放大查看附近条目" : ""),
          () => {
            if (!p.id || (count > 1 && !active && p.level >= 2 && s.scale < 64))
              ctx.explore(p, Math.max(s.scale * 1.7, p.level === 1 ? 3 : 2.3))
            else focus(p.id, true)
          },
        )
        if (current === key) restore = g
        if (x < 0 || x > w || y < 0 || y > h) g.setAttribute("tabindex", "-1")
      }
      restore?.focus({ preventScroll: true })
      counter.textContent = layers[level] + " · 视口 " + visible + " 个节点"
      ctx.zoom.textContent = Math.round(s.scale * 100) + "%"
      legend.textContent = "滚轮逐层展开 · 拖动平移 · + 数字表示附近折叠项"
    }
    function queue() {
      if (!frame) frame = requestAnimationFrame(paint)
    }
    function move(x, y, k, smooth = false) {
      cancelAnimationFrame(animation)
      const start = performance.now(),
        x0 = s.cx,
        y0 = s.cy,
        k0 = s.scale
      k = Math.max(1, Math.min(64, k))
      function step(time) {
        const t = 1 - Math.pow(1 - Math.min(1, (time - start) / 340), 3)
        s.cx = x0 + (x - x0) * t
        s.cy = y0 + (y - y0) * t
        s.scale = k0 + (k - k0) * t
        queue()
        if (t < 1) animation = requestAnimationFrame(step)
      }
      if (smooth && !matchMedia("(prefers-reduced-motion: reduce)").matches)
        animation = requestAnimationFrame(step)
      else {
        s.cx = x
        s.cy = y
        s.scale = k
        queue()
      }
    }
    const observer = new ResizeObserver(queue)
    observer.observe(canvas)
    s.cx ??= 0
    s.cy ??= 0
    s.scale ||= 1
    if (s.destination) {
      const { x, y, zoom } = s.destination
      delete s.destination
      move(x, y, zoom, true)
    } else if (target && s.locate) {
      const zoom = target.level === 0 ? 2.3 : Math.max(threshold[target.level], 3)
      move(target.x, target.y, Math.max(zoom, s.scale), s.locate === "animate")
    }
    delete s.locate
    paint()
    ctx.mount({
      zoom(k, event) {
        k = Math.max(1, Math.min(64, k))
        const rect = canvas.getBoundingClientRect()
        const delta = (1 / s.scale - 1 / k) / fit()
        const dx = event ? event.clientX - rect.left - rect.width / 2 : 0
        const dy = event ? event.clientY - rect.top - rect.height / 2 : 0
        move(s.cx + dx * delta, s.cy + dy * delta, k)
      },
      pan(dx, dy) {
        move(s.cx + dx / (fit() * s.scale), s.cy + dy / (fit() * s.scale), s.scale)
      },
      reset() {
        move(0, 0, 1, true)
      },
      destroy() {
        observer.disconnect()
        cancelAnimationFrame(frame)
        cancelAnimationFrame(animation)
      },
    })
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
  function timeline(rows, historyMode) {
    const stream = el("section", null, "chronicle")
    const years = new Map()
    let selected
    ctx.canvas.append(stream)
    for (const event of rows) {
      const n = node(event.id)
      const year = event.date.slice(0, 4) || "日期待补"
      if (!years.has(year)) {
        const heading = el("h2", year)
        years.set(year, heading)
        stream.append(heading)
      }
      const active = !!s.id && [event.id, event.work, event.paper].includes(s.id)
      const row = el("article", null, active ? "moment selected" : "moment")
      if (active && !selected) selected = row
      const stamp = el("div", event.date || "未注明", "stamp")
      const body = el("div", null, "moment-body")
      const top = el("div", null, "moment-top")
      top.append(
        button(n.title, () => focus(event.id), "moment-title"),
        button("展开阅读", () => ctx.readNode(event.id), "read-action"),
      )
      const info = [kind(n), labels[n.status], ...[...affiliations(n)].map(name)]
      body.append(top, el("small", info.join("  ·  ")))
      const change = event.change || n.contribution || n.change || n.findings
      const limit = event.question || n.limitation || n.limitations
      if (change) body.append(el("p", change))
      if (limit) body.append(el("p", limit, "muted"))
      const links = el("div", null, "moment-links")
      function related(id, label) {
        links.append(button(label + " · " + name(id), () => focus(id)))
      }
      if (historyMode) {
        if (event.work) related(event.work, "成果")
        if (event.paper) related(event.paper, "论文")
        for (const edge of out(event.id)) {
          if (edge.type === "extends")
            related(edge.to, edge.status === "verified" ? "继承自" : "待核继承")
        }
      } else {
        for (const e of [...out(n.id), ...incoming(n.id)]) {
          if (
            ["documented_by", "project", "implements", "proposes", "associated_with"].includes(
              e.type,
            )
          )
            related(e.from === n.id ? e.to : e.from, labels[e.type] + " · " + labels[e.status])
        }
      }
      if (links.childElementCount) body.append(links)
      row.append(stamp, body)
      stream.append(row)
    }
    function locate(target) {
      ctx.canvas.scrollTo({
        top:
          target.getBoundingClientRect().top -
          ctx.canvas.getBoundingClientRect().top +
          ctx.canvas.scrollTop -
          52,
      })
    }
    if (years.size > 1) {
      const nav = select(
        "跳至年份",
        [["", "跳至年份"], ...[...years.keys()].map((k) => [k, k])],
        "",
        (year) => {
          if (year) locate(years.get(year))
          nav.value = ""
        },
      )
      filters.append(nav)
    }
    filters.append(el("small", rows.length + (historyMode ? " 条事件" : " 项成果")))
    if (selected) filters.append(button("定位所选", () => locate(selected)))
    else if (chosen) filters.append(el("small", "当前列表不含所选条目"))
    legend.textContent = historyMode
      ? "按记录日期排列 · 继承关系单独标注"
      : "按日期从新到旧 · 未注明日期的成果列在末尾"
  }

  function evolution() {
    const rows = (v3?.evolution ?? []).map((e) => ({
      ...e,
      id: e.node,
      date: e.date?.replaceAll("/", "-") || "",
    }))
    const recorded = new Set(rows.map((e) => e.id))
    for (const n of all) {
      if (recorded.has(n.id)) continue
      const date = n.releasedAt || (!v3 && n.publishedAt) || ""
      if (date || [...out(n.id), ...incoming(n.id)].some((e) => e.type === "extends"))
        rows.push({ id: n.id, date })
    }
    if (!rows.length) return empty("尚无时间线", "可记录发布日期或有依据的技术继承关系。")
    rows.sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999"))
    timeline(rows, true)
  }

  function nodePage() {
    if (!chosen) {
      empty("选择一个节点", "从左侧索引选择条目，或按 / 搜索名称、缩写和 ID。")
      return
    }
    const article = el("article")
    article.id = "article"
    ctx.canvas.append(article)
    ctx.detail(article, true)
    if (chosen.structure?.nodes?.length) {
      const previous = filters.childElementCount
      local(false)
      const diagram = el("div", null, "node-diagram")
      diagram.append(svg)
      const figure = el("details", null, "flow-diagram")
      const flowTools = el("div", null, "tools")
      flowTools.append(...[...filters.children].slice(previous))
      figure.append(el("summary", "查看模块与数据流"), flowTools, diagram)
      figure.open = !!s.flowOpen
      figure.ontoggle = () => {
        if (figure.isConnected) s.flowOpen = figure.open
      }
      const prose = article.querySelector(".prose")
      if (prose) prose.before(figure)
      else article.append(figure)
    }
    const contents = select("跳至章节", [], "", (i) => {
      if (i !== "") headings[+i]?.scrollIntoView({ block: "start" })
      contents.value = ""
    })
    let headings
    function chapters() {
      headings = [
        ...article.querySelectorAll(".prose :is(h1,h2,h3,h4,h5,h6), :scope > h3, .supplement h3"),
      ].filter((h) => !h.closest("details,[hidden]"))
      contents.replaceChildren(
        new Option("跳至章节", ""),
        ...headings.map((h, i) => new Option(h.textContent.trim(), String(i))),
      )
      contents.hidden = !headings.length
    }
    article.addEventListener("chapters", chapters)
    chapters()
    filters.append(contents)
    filters.append(
      button("在全景中定位", () => jump({ view: 0, id: s.id, scale: 0, locate: true })),
    )
    if (!chosen.structure?.nodes?.length) legend.textContent = kind(chosen) + " · " + chosen.title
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
    if (!graphData) return engineering()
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
    board(
      Math.max(940, ...[...points.values()].map((p) => p[0] + 285)),
      Math.max(work ? 520 : 200, height),
    )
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
      card(
        id,
        x,
        y,
        [part.shape || (part.refId ? node(part.refId)?.titleEn : null) || part.key, part.phase]
          .filter(Boolean)
          .join(" · "),
        218,
        {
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
        },
      )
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
      if (!work && y === v && Math.abs(x - u) > 320) {
        const route = y - 29
        path(
          `M${x + 109} ${y} C${x + 109} ${route - 12} ${u + 109} ${route - 12} ${u + 109} ${v}`,
          colors[e.type],
          1.7,
          e.type === "gradient",
          true,
          note,
        )
      } else if (x === u)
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
    legend.textContent =
      "绿 数据 · 蓝 梯度 · 黄 更新 · 灰 控制" +
      (parts.some((p) => p.parentKey) ? "　 /　点击 + 展开" : "")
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
    timeline(
      rows.map((n) => ({ id: n.id, date: date(n) })),
      false,
    )
  }
  ;[
    overview,
    learning,
    evolution,
    nodePage,
    () => local(true),
    frontier,
    () => connections(ctx),
    () => systemView(ctx),
  ][s.view]()
}
