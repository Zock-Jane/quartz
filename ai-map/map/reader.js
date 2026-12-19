import { traceLab } from "./attention.js"
// Parse in an inert template. Only copy reading elements, never the original attributes or scripts.
const textTags = new Set(
  "a p br hr div span strong em b i u del s mark sub sup kbd small abbr cite q samp var h1 h2 h3 h4 h5 h6 ul ol li dl dt dd pre code blockquote details summary table caption thead tbody tfoot th tr td img figure figcaption ruby rt".split(
    " ",
  ),
)
const mathTags = new Set(
  "math semantics mrow mi mn mo mtext mspace msub msup msubsup mfrac msqrt mroot munder mover munderover mtable mtr mtd mfenced mstyle mpadded mmultiscripts".split(
    " ",
  ),
)

function resource(raw, base) {
  if (!raw) return
  try {
    const url = new URL(raw, base)
    if (["https:", "http:"].includes(url.protocol)) return url
    if (
      url.protocol === "file:" &&
      !url.host &&
      !/^[a-z]+:|^[\\/]/i.test(raw.trim()) &&
      url.href.startsWith(new URL("./", location.href).href)
    )
      return url
  } catch {
    return
  }
}

function copyBody(source, base, library) {
  const root = document.createElement("div")
  const anchors = new Map()
  function copy(parent, child) {
    if (child.nodeType === Node.TEXT_NODE) {
      parent.append(child.data)
      return
    }
    if (child.nodeType !== Node.ELEMENT_NODE) return
    const tag = child.localName
    if (
      child.matches(
        "script,style,iframe,object,embed,template,svg,button,form,annotation,.katex-html,[role=anchor],.heading-collapse-indicator",
      )
    )
      return
    let target = parent
    if (textTags.has(tag) || mathTags.has(tag)) {
      target = mathTags.has(tag)
        ? document.createElementNS("http://www.w3.org/1998/Math/MathML", tag)
        : document.createElement(tag)
      parent.append(target)
      if (child.id && !anchors.has(child.id)) anchors.set(child.id, target)
      if (tag === "img") {
        const url = resource(child.getAttribute("src"), base)
        const src = url && (library ? library.img(url) : url.href)
        if (src) target.src = src
        target.alt = child.getAttribute("alt") || ""
      }
      if (tag === "a") {
        const raw = child.getAttribute("href")
        const url = resource(raw, base)
        if (url) {
          if (raw.startsWith("#")) {
            target.href = raw
            target.onclick = (event) => {
              event.preventDefault()
              let id = raw.slice(1)
              try {
                id = decodeURIComponent(id)
              } catch {
                return
              }
              const section = anchors.get(id)
              if (section) {
                section.closest("details")?.setAttribute("open", "")
                section.scrollIntoView()
              }
            }
          } else if (library && url.origin === "https://local.invalid") {
            const slug = library.ref(url)
            if (slug) {
              target.href = "#"
              target.dataset.slug = slug
              target.addEventListener("click", (event) => {
                event.preventDefault()
                if (
                  !target.dataset.linked ||
                  event.metaKey ||
                  event.ctrlKey ||
                  event.altKey ||
                  event.shiftKey
                )
                  library.open(slug)
              })
            }
          } else {
            if (
              url.protocol === "file:" &&
              child.hasAttribute("data-slug") &&
              !url.pathname.endsWith(".html")
            ) {
              url.pathname += url.pathname.endsWith("/") ? "index.html" : ".html"
            }
            if (!library && child.dataset.slug && !url.hash && url.origin === location.origin)
              target.dataset.slug = child.dataset.slug
            target.href = url.href
            target.target = "_blank"
            target.rel = "noopener noreferrer"
          }
        }
      }
      if (tag === "ol" && child.hasAttribute("start")) target.start = child.start
      if (tag === "td" || tag === "th") {
        target.colSpan = child.colSpan
        target.rowSpan = child.rowSpan
      }
    }
    for (const node of child.childNodes) copy(target, node)
  }
  for (const node of source.childNodes) copy(root, node)
  return root
}

export async function articleBody(article, url, live, signal, library) {
  const template = document.createElement("template")
  let source
  if (library) {
    url =
      "https://local.invalid/" + article.slug.split("/").map(encodeURIComponent).join("/") + ".md"
    template.innerHTML = library.source(article.slug)
    source = template.content
  } else if (live) {
    const response = await fetch(url, { signal, cache: "no-store" })
    if (!response.ok) throw Error(String(response.status))
    template.innerHTML = await response.text()
    source = template.content.querySelector("main article")
  } else {
    const payload = document.getElementById("body-" + encodeURIComponent(article.slug))
    if (!payload) throw Error("未找到离线正文")
    template.innerHTML = JSON.parse(payload.textContent)
    source = template.content
  }
  if (!source) throw Error("未找到正文")
  const body = copyBody(source.querySelector(".markdown-preview-view") ?? source, url, library)
  if (!body.textContent.trim() && !body.querySelector("img")) throw Error("正文为空")
  const first = body.querySelector("h1")
  if (first?.textContent.trim() === article.title) first.remove()
  for (const heading of body.querySelectorAll("h2,h3")) {
    if (!/^(资料与审校|审校信息|版本信息|资料审校)$/.test(heading.textContent.trim())) continue
    const block = heading.parentElement.parentElement === body ? heading.parentElement : heading
    const details = document.createElement("details")
    const summary = document.createElement("summary")
    summary.textContent = heading.textContent
    details.append(summary)
    block.replaceWith(details)
    while (details.nextSibling) {
      const next = details.nextSibling
      if (next.nodeType === 1 && (next.matches("h1,h2,h3,hr") || next.querySelector("h1,h2,h3,hr")))
        break
      details.append(next)
    }
  }
  return body
}

// Match only indexed Quartz articles. Keep modifier clicks and external URLs native.
export function connectReading(body, pages, open, current, node) {
  const seen = new Set(),
    groups = new Map()
  const bySlug = new Map()
  for (const [id, articles] of pages)
    for (const a of articles) if (!bySlug.has(a.slug) || id === current) bySlug.set(a.slug, id)
  for (const link of body.querySelectorAll("a[data-slug]")) {
    const slug = link.dataset.slug
    const id = bySlug.get(slug)
    if (!id) continue
    if (link.getAttribute("href") === "#") link.dataset.linked = "1"
    const n = node(id)
    if (n.definition) {
      const p = link.closest("p")
      if (p && id !== current && !seen.has(id)) {
        seen.add(id)
        const note = document.createElement("details")
        note.className = "term-expand"
        const summary = document.createElement("summary")
        summary.textContent = "就地理解 · " + n.title
        note.append(summary)
        for (const value of [
          n.definition,
          n.example && "例如　" + n.example,
          n.failure && "注意　" + n.failure,
        ]) {
          if (!value) continue
          const line = document.createElement("p")
          line.textContent = value
          note.append(line)
        }
        const more = document.createElement("button")
        more.textContent = "阅读完整概念"
        more.onclick = () => open(id, slug)
        note.append(more)
        const group = groups.get(p) ?? document.createElement("div")
        if (!groups.has(p)) {
          groups.set(p, group)
          group.className = "term-group"
          p.after(group)
        }
        group.append(note)
      }
      link.setAttribute("aria-description", n.definition)
      link.addEventListener("focus", preview)
      link.addEventListener("pointerenter", preview)
      link.addEventListener("blur", hide)
      link.addEventListener("pointerleave", hide)
      function hide() {
        body.querySelector(".term-note")?.remove()
      }
      function preview() {
        hide()
        const rect = link.getBoundingClientRect()
        const tip = document.createElement("span")
        tip.className = "term-note"
        tip.textContent = n.title + " · " + n.definition
        body.append(tip)

        tip.style.left = Math.max(8, Math.min(rect.left, innerWidth - tip.offsetWidth - 10)) + "px"
        tip.style.top =
          (rect.bottom + tip.offsetHeight + 12 < innerHeight
            ? rect.bottom + 6
            : Math.max(8, rect.top - tip.offsetHeight - 6)) + "px"
      }
    }
    link.addEventListener("click", (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || event.button) return
      event.preventDefault()
      open(id, slug)
    })
  }
}

export function studyGuide(n, { el }) {
  const box = el("details", null, "study-guide")
  const prompt = n.quiz?.question
  box.append(el("summary", prompt ? "先想一想 · " + prompt : "读懂这个概念"))
  const labels = {
    model_case: ["模型接收", "模型输出", "学习信号与机制", "如何评估"],
    implementation_case: ["接口输入", "处理结果", "运行机制", "排查方法"],
    method: ["适用条件与输入", "得到什么", "关键操作", "对照检查"],
  }[n.kind] ?? ["已知条件", "得到什么", "依据与信号", "如何检验"]
  for (const [i, key] of ["inputs", "outputs", "targetSource", "validation"].entries()) {
    const label = labels[i]
    if (typeof n[key] !== "string") continue
    const p = el("p")
    p.append(el("b", label + "　"), n[key])
    box.append(p)
  }
  if (n.quiz?.answer && !n.quiz.options) {
    const d = el("details")
    d.append(el("summary", "核对答案"), el("p", n.quiz.answer))
    if (n.quiz.explanation) d.append(el("p", n.quiz.explanation))
    box.append(d)
  }
  return box
}

export function showComparison(
  n,
  choices,
  readNode,
  { el, button, select, formatValue, node, adjacent },
) {
  const dialog = el("dialog", null, "comparison")
  const title = el("h2", "概念对照")
  dialog.setAttribute("aria-label", title.textContent)
  const insight = el("p", null, "compare-insight")
  const table = el("table")
  const pick = select(
    "选择对照概念",
    choices.map((x) => [x.id, x.title + (x.titleEn ? " · " + x.titleEn : "")]),
    choices[0]?.id,
    draw,
  )
  function draw() {
    const other = choices.find((x) => x.id === pick.value)
    table.replaceChildren()
    for (const [label, field] of [
      ["概念", "title"],
      ["英文", "titleEn"],
      ["解决什么", "definition"],
      ["输入", "inputs"],
      ["输出", "outputs"],
      ["依据与信号", "targetSource"],
      ["如何判断", "validation"],
      ["例子", "example"],
      ["容易混淆", "failure"],
    ]) {
      if (!n[field] && !other[field]) continue
      const row = table.insertRow()
      row.append(el("th", label))
      for (const x of [n, other])
        row.insertCell().textContent = x[field] ? formatValue(x[field]) : "—"
    }
    const relation = adjacent.find((e) => e.from === other.id || e.to === other.id)
    insight.textContent = relation?.reason ?? "自由对照 · 两者未登记直接对比关系"
    const evidence = table.insertRow()
    evidence.append(el("th", "关联资料"))
    for (const x of [n, other]) {
      const cell = evidence.insertCell()
      const links = (x.sourceIds ?? [])
        .map(node)
        .filter((v) => v?.url && /^https?:\/\//i.test(v.url))
      if (!links.length) cell.textContent = "暂无外部资料"
      for (const entry of links) {
        const a = el("a", entry.title + " ↗")
        a.href = entry.url
        a.target = "_blank"
        a.rel = "noopener noreferrer"
        if (entry.locator) a.title = entry.locator
        cell.append(a)
      }
    }
  }
  if (!choices.length) return
  draw()
  dialog.append(
    button("关闭", () => dialog.close(), "close"),
    title,
    pick,
    insight,
    table,
    button(
      "阅读对照项",
      () => {
        dialog.close()
        readNode(pick.value)
      },
      "primary",
    ),
  )
  dialog.onclose = () => dialog.remove()
  document.body.append(dialog)
  dialog.showModal()
}
export function experiment(data, state, { el, button }) {
  const box = el("section", null, "experiment")
  const output = el("div")
  output.setAttribute("aria-live", "polite")
  const buttons = data.cases.map((row, i) => button(row.label, () => draw(i)))
  function draw(i) {
    state.sample = i
    buttons.forEach((b, k) => b.setAttribute("aria-pressed", k === i))
    const sample = data.cases[i]
    output.replaceChildren(el("code", sample.result), el("p", sample.why))
  }
  box.append(el("strong", data.prompt), ...buttons, output)
  draw(data.cases[state.sample] ? state.sample : 0)
  return box
}

// Shape arithmetic only. No expressions from the knowledge base are evaluated.
export function attentionLab(state, ui) {
  const { el, button } = ui
  const lab = el("section", null, "attention-workbench")
  const tabs = el("div", null, "lab-tabs")
  const trace = traceLab(state, ui)
  const tensor = tensorLab(state, ui)
  const calculate = button("计算与梯度", () => show(false))
  const shapes = button("张量与显存", () => show(true))
  function show(active) {
    state.showShapes = active
    trace.hidden = active
    tensor.hidden = !active
    calculate.setAttribute("aria-pressed", !active)
    shapes.setAttribute("aria-pressed", active)
  }
  tabs.append(calculate, shapes)
  lab.append(tabs, trace, tensor)
  show(!!state.showShapes)
  return lab
}

function tensorLab(state, { el, select }) {
  const section = el("section", null, "attention-lab")
  section.append(el("strong", "图像变大时，注意力矩阵会占多少显存？"))
  const controls = el("div", null, "attention-inputs")
  const result = el("output")
  result.setAttribute("aria-live", "polite")
  const options = [
    ["图像边长", [112, 224, 336, 448, 672, 896], 224],
    ["图块边长", [8, 16, 32], 16],
    ["注意力头数", [6, 8, 12, 16, 24], 12],
    ["批大小", [1, 2, 4, 8], 2],
  ]
  const inputs = options.map(([title, values, initial], i) => {
    const label = el("label", title)
    const control = select(
      title,
      values.map((v) => [v, v]),
      state.tensor?.[i] ?? initial,
      update,
    )
    label.append(control)
    controls.append(label)
    return control
  })
  function update() {
    const [side, patch, heads, batch] = (state.tensor = inputs.map((input) => Number(input.value)))
    result.replaceChildren()
    if (side % patch) {
      result.textContent = "图块不能整齐铺满这张图。这里不补边，请调整边长。"
      return
    }
    const width = side / patch,
      n = width ** 2,
      depth = 768 / heads
    const scores = batch * heads * n * n,
      qkv = 3 * batch * n * 768
    const memory = (count) =>
      ((count * 2) / 1048576).toLocaleString("zh-CN", { maximumFractionDigits: 2 }) + " MiB"
    result.append(
      el("code", "N = " + width + " × " + width + " = " + n + " 个图块，单头维度 " + depth),
    )
    for (const [title, shape, count] of [
      ["Q、K、V 合计", [batch, heads, n, depth], qkv],
      ["QKᵀ 得分", [batch, heads, n, n], scores],
    ]) {
      result.append(
        el(
          "code",
          title +
            "　[" +
            shape.join(" × ") +
            "]" +
            (title.startsWith("Q、") ? " × 3" : "") +
            "　" +
            memory(count),
        ),
      )
      const meter = el("div", null, "meter"),
        fill = el("span")
      fill.style.width = (100 * count) / Math.max(scores, qkv) + "%"
      meter.append(fill)
      result.append(meter)
    }
    result.append(el("code", "合并多头 → [" + [batch, n, 768].join(" × ") + "]"))
  }
  section.append(
    controls,
    result,
    el(
      "small",
      "假设使用方形 RGB 图像，无额外词元，隐藏维度固定 768，FP16 每元素 2 字节。只估算显式张量，不含梯度、优化器及其他激活。分块实现可避免写出完整得分矩阵。",
    ),
  )
  update()
  return section
}
