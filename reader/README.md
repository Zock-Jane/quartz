# Quartz Reader

下载阅读器发布包，解压后用桌面浏览器打开 `Quartz-Reader.html`。单个 HTML 已内置程序、示例和许可文本，阅读时无需 Node、服务器或联网。点击外部文献链接时才会离开阅读器。完整知识库由持有者单独传递。

## 阅读与换机

1. 在书库中选择 ZIP，或选择同时包含 `data/v3/` 和 `content/` 的文件夹。文件夹选择器可能显示“上传”，阅读器只在浏览器内处理文件。
2. 左侧搜索概念或文章。地图左上方的「书库」可切回其他知识包。左下角数据库图标可导出知识包，或单独导出与导入学习进度。
3. 勾选保留副本后，可从同一浏览器的「最近打开」回读。副本不监听原始目录，更新时重新导入。再次导入同一 ID 可替换副本，进度按 ID 沿用。移除副本不删除进度或原文件。

浏览器可能限制本地文件的存储。移动 HTML、清空浏览器或换机前请备份进度。无痕会话关闭后可能丢失记录。建议优先使用桌面 Chrome 或 Edge。

## 数据契约

解压 Example.zip 可得到一份最小示例。ZIP 支持根目录或单层外包装文件夹。根目录中的 manifest.json 示例为

```json
{
  "id": "optics",
  "name": "光与成像",
  "version": "1.0.0",
  "schemaVersion": 3,
  "minReaderVersion": "1.0.0",
  "content": "content",
  "data": "data/v3"
}
```

- ID 使用字母、数字、点、下划线和短横线，以字母或数字开头，最多 128 位。不同知识库应使用不同 ID。无清单的旧 V3 包按根目录名或 ZIP 名及领域表生成 ID，导出时自动补清单。长期分发请固定 ID。
- data/v3/ 需要 domains.json、nodes.jsonl、edges.jsonl、entities.jsonl 和 sources.jsonl，可选 paths.json、evolution.json。若有 SHA256SUMS 将核对其中列出的数据文件，修改数据时请同步更新。清单与摘要不证明作者身份。
- content/ 中至少有一篇 Markdown 带 YAML 数组 `knowledgeIds: [aperture]`。文章按需解析，支持常用 Markdown、表格、美元符号数学公式、相对路径 Markdown 链接与 PNG、JPEG、WebP、GIF、SVG、AVIF 插图。便携版不运行站点插件、包内脚本或自定义主题，不会自动加载外部图片。现有 Quartz 构建和开发预览可继续独立使用。
- 单个 ZIP 和导入的展开数据分别限制为 512 MiB，ZIP 条目和导入文件各不超过 20000。使用未加密 ZIP 的存储或 Deflate 压缩方式。大包导入和导出需足够内存。
- 导出仅包含识别的资料、正文、图片、清单与许可。跳过隐藏路径、private、templates、site、progress 目录，以及标为 draft、encrypted、private 或 unlisted 的文章。普通目录中的独立图片、元数据和正文仍可能含有私人信息。分享前检查内容与第三方许可，保留署名。

## 从源码构建

在仓库根目录执行以下命令，仅下载阅读器构建依赖。

```sh
npm ci --prefix reader --ignore-scripts
npm run build --prefix reader
```

发布时只选择 reader/dist/ 内的 Quartz-Reader-v1.0.0.zip 和 SHA256SUMS。构建仅引用仓库中的地图组件、示例和依赖，不读取用户知识库。勿将私人知识包放到源码、构建目录或 GitHub。
