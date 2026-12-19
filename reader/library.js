import { Marked } from "marked"
import katex from "katex"
import { loadFiles, openPack, exportZip } from "./pack.js"
import { articleBody, connectReading } from "../ai-map/map/reader.js"

const $ = (id) => document.getElementById(id)
const markdown = new Marked()
for (const block of [true, false]) {
  const name = block ? "blockMath" : "inlineMath"
  markdown.use({
    extensions: [
      {
        name,
        level: block ? "block" : "inline",
        start(src) {
          return src.indexOf(block ? "$$" : "$")
        },
        tokenizer(src) {
          const hit = (
            block ? /^\$\$([\s\S]+?)\$\$(?:\r?\n|$)/ : /^\$(?!\s|\$)((?:\\.|[^$\n\\])+?)\$(?!\d)/
          ).exec(src)
          if (hit) return { type: name, raw: hit[0], text: hit[1] }
        },
        renderer(token) {
          return katex.renderToString(token.text, {
            output: "mathml",
            displayMode: block,
            throwOnError: false,
            trust: false,
            maxSize: 20,
          })
        },
      },
    ],
  })
}
function reader(pack) {
  const { docs, files } = pack
  const images = new Map()
  function resolve(url) {
    if (url.origin !== "https://local.invalid") return
    try {
      return decodeURIComponent(url.pathname.slice(1))
    } catch {
      return
    }
  }
  function img(url) {
    const file = resolve(url)
    if (!file) return
    const bytes = files.get("content/" + file)
    const type = /\.(png|gif|jpe?g|webp|svg|avif)$/i.exec(file)?.[1].toLowerCase()
    if (!bytes || !type) return
    if (!images.has(file))
      images.set(
        file,
        URL.createObjectURL(
          new Blob([bytes], { type: "image/" + ({ jpg: "jpeg", svg: "svg+xml" }[type] ?? type) }),
        ),
      )
    return images.get(file)
  }
  function source(slug) {
    const doc = docs.get(slug)
    if (!doc) throw Error("找不到正文")
    return markdown.parse(doc.body)
  }
  function ref(url) {
    const path = resolve(url)
    if (!path) return
    const slug = path.replace(/\.(md|html)$/i, "")
    if (docs.has(slug)) return slug
    if (docs.has(slug + "/index")) return slug + "/index"
  }
  const modal = document.createElement("dialog")
  modal.id = "book-modal"
  document.body.append(modal)
  async function open(slug) {
    const doc = docs.get(slug)
    const close = document.createElement("button")
    close.textContent = "关闭阅读"
    close.onclick = () => modal.close()
    const title = document.createElement("h2")
    title.textContent = doc.title
    modal.replaceChildren(close, title)
    if (!modal.open) modal.showModal()
    try {
      const body = await articleBody(doc, "", false, null, api)
      connectReading(
        body,
        pack.graph.pages,
        (_, id) => open(id),
        null,
        (id) => pack.graph.nodes.get(id),
      )
      modal.append(body)
      modal.scrollTop = 0
    } catch (e) {
      modal.append(e.message)
    }
  }
  const api = { source, ref, img, open, graph: pack.graph, id: pack.meta.id }
  return api
}

function database() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("quartz.reader.library.v1", 1)
    request.onupgradeneeded = () => {
      for (const store of ["recent", "files"]) request.result.createObjectStore(store)
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result)
  })
}
async function cache(action, id, pack) {
  const db = await database()
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(
        ["recent", "files"],
        action === "list" || action === "read" ? "readonly" : "readwrite",
      )
      const recent = tx.objectStore("recent"),
        files = tx.objectStore("files")
      let result
      tx.oncomplete = () => resolve(result?.result)
      tx.onabort = () => reject(tx.error)
      if (action === "list") result = recent.getAll()
      if (action === "read") result = files.get(id)
      if (action === "save" || action === "touch") {
        recent.put(
          {
            id,
            name: pack.meta.name,
            version: pack.meta.version,
            count: pack.count,
            time: Date.now(),
          },
          id,
        )
        if (action === "save") files.put(pack.files, id)
      }
      if (action === "remove") {
        recent.delete(id)
        files.delete(id)
      }
    })
  } finally {
    db.close()
  }
}
function download(data, name) {
  const link = document.createElement("a")
  link.download = name
  link.href = URL.createObjectURL(new Blob([data], { type: "application/zip" }))
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}
const sample = () => Uint8Array.from(atob(EXAMPLE_ZIP), (c) => c.charCodeAt(0))
function button(text, run) {
  const b = document.createElement("button")
  b.textContent = text
  b.onclick = run
  return b
}
function status(msg, error = false) {
  $("pack-status").textContent = msg
  $("pack-status").classList.toggle("error", error)
}
async function recentBooks() {
  const rows = await cache("list")
  $("books").replaceChildren()
  for (const row of rows.sort((a, b) => b.time - a.time)) {
    const line = document.createElement("div")
    line.className = "book"
    const meta = document.createElement("div")
    meta.className = "meta"
    const title = document.createElement("b"),
      info = document.createElement("small")
    title.textContent = row.name
    info.textContent =
      row.version + " · " + row.count + " 篇关联文章 · " + new Date(row.time).toLocaleDateString()
    meta.append(title, info)
    const remove = button("移除副本", async () => {
      if (!confirm("仅从浏览器移除「" + row.name + "」的缓存。原文件和学习进度保留。")) return
      try {
        await cache("remove", row.id)
        await recentBooks()
      } catch (e) {
        status(e.message, true)
      }
    })
    remove.className = "quiet"
    line.append(
      meta,
      remove,
      button("打开副本 →", () => start(null, row.name, row.id)),
    )
    $("books").append(line)
  }
}
let ready,
  busy = false
async function start(input, name, cached, demo = false) {
  if (busy) return
  busy = true
  $("shelf").inert = true
  status("正在读取文件并校验知识索引…")
  try {
    const files = cached ? await cache("read", cached) : await loadFiles(input)
    if (!files) throw Error("本机副本不可用，请重新打开原始知识包。")
    const pack = await openPack(files, name)
    if (cached && pack.meta.id !== cached) throw Error("缓存标识不一致，请重新导入。")
    let warning = ""
    if (cached || ($("remember").checked && !demo)) {
      try {
        if (!cached) {
          const existing = (await cache("list")).find((r) => r.id === pack.meta.id)
          if (
            existing &&
            !confirm(
              "将替换「" + existing.name + "」的浏览器副本。相同 ID 将沿用原有学习进度，是否继续？",
            )
          ) {
            status("已取消替换。")
            return
          }
        }
        await cache(cached ? "touch" : "save", pack.meta.id, pack)
      } catch {
        warning = "无法保存本机副本，下次请重新选择知识包。"
      }
    }
    const api = reader(pack)
    const home = button("书库", () => location.reload())
    home.id = "switch-pack"
    home.title = pack.meta.name + " · 返回本地书库"
    $("back").before(home)
    $("load").hidden = true
    const heading = document.createElement("strong")
    heading.textContent = pack.meta.name
    $("drawer").prepend(heading)
    heading.after(
      button("导出知识包", () => {
        if (
          !confirm(
            "导出将包含知识数据、正文和附件。请确认其中没有私人内容且有权分享。个人进度不会导出。",
          )
        )
          return
        try {
          download(exportZip(pack.files), pack.meta.id + ".zip")
        } catch (e) {
          alert("导出失败 · " + e.message)
        }
      }),
    )
    if (pack.docs.has("index")) heading.after(button("阅读首页", () => api.open("index")))
    document.title = pack.meta.name + " · Quartz Reader"
    if (warning) $("storage").textContent = warning
    document.body.classList.remove("choosing")
    $("shelf").remove()
    ready(api)
  } catch (e) {
    status(e.message || "无法读取该知识包。", true)
  } finally {
    busy = false
    if ($("shelf")) $("shelf").inert = false
  }
}
function chooseZip(file) {
  if (file) start(file, file.name.replace(/\.zip$/i, ""))
}
$("edition").textContent = "本地阅读器　v" + READER_VERSION
$("pick-zip").onclick = () => $("zip-file").click()
$("zip-file").onchange = (e) => {
  chooseZip(e.target.files[0])
  e.target.value = ""
}
$("pick-dir").onclick = () => $("dir-files").click()
$("dir-files").onchange = (e) => {
  const files = [...e.target.files]
  if (files.length) start(files, files[0].webkitRelativePath.split("/")[0])
  e.target.value = ""
}
$("demo").onclick = () => start(new Blob([sample()]), "示例", null, true)
$("demo-download").onclick = () => download(sample(), "Example.zip")
$("shelf").ondragover = (e) => {
  e.preventDefault()
  $("shelf").classList.add("dragging")
}
$("shelf").ondragleave = () => $("shelf").classList.remove("dragging")
$("shelf").ondrop = (e) => {
  e.preventDefault()
  $("shelf").classList.remove("dragging")
  chooseZip(e.dataTransfer.files[0])
}
recentBooks().catch(() => {
  if (!$("remember")) return
  $("remember").checked = false
  $("remember").disabled = true
  status("此浏览器不支持保存本地副本，仍可直接打开。")
})
window.quartzLibrary = new Promise((resolve) => {
  ready = resolve
})
