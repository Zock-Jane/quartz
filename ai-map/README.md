# 知识地图 · Quartz 5

GitHub 维护程序和数据契约。知识输入、附件、生成站点与个人进度留在仓库外，不能通过 Git 同步。需要 Node.js 22.22 以上、npm 10.9.2 以上。首次检出后，在根目录确认没有需要保留的自定义 Git 钩子，再为本机仓库启用路径检查。

```sh
git config --local core.hooksPath .githooks
npm ci
npx quartz build
```

默认数据根为 `~/Documents/personal/quartz-data/`。默认根不存在时首次构建建立空目录及七个空数组。跨主机请单独迁移 `content/`、`data/` 和可选的 `progress/`，不要把数据放在任何 Git 工作树中。可设置 `QUARTZ_DATA_DIR` 为已准备好的绝对目录。显式指定的目录缺失、已有目录缺少所选格式的必需文件、软链接、Git 路径或单独改写输入输出位置会导致构建失败。

- 普通构建后直接打开数据根下的 `site/map.html`。日常写作运行 `npx quartz build --serve` 访问 `/map.html`。开发预览监听正文、地图模块和当前数据文件。站点内含完整数据，包括待核资料和 `static/knowledgeIndex.json`。请勿将站点上传、发布或提交。仅把生成文件放在 `site/`，构建会清理有归属标记的输出目录。旧版仓库内的 `public/` 不再更新。
- 在文章 front matter 设置字符串数组 `knowledgeIds`。可见文章提供直达节点的链接，详情可返回正文。草稿过滤沿用站点配置，未列出和加密文章不生成地图回链。
- 临时加载 V3、七份 JSON 或一份索引不会写回源文件。临时进度单独使用，刷新前可手动导出到仓库外的 `progress/`。跨地址或换机请显式导入，浏览器不会自动同步。
- 选择节点后打开学习路线。最多三个目标共享前置条目，未指定深度时按 L1 起适用。
- 本 fork 禁用 `quartz sync`。启用钩子后，常规提交和推送将检查受保护路径，包括要推送的中间提交。其他主机需要重新启用。钩子不识别复制到任意源码文件中的隐私信息，也不能阻止手动绕过检查。

## 用户入口和组件职责

读者可从具身智能的任务链进入，也可独立浏览任何领域。首个主题覆盖 AI 全领域，数学展开到模型直接依赖，硬件覆盖训练和部署。主线按任务与指令、感知与定位、空间建模、状态与预测、决策与规划、动作与控制、反馈与评估排列。这是学习导航顺序，不自动产生必修关系或机器人执行顺序。

| 组件 | 使用者需要完成的事 | 职责边界 |
| --- | --- | --- |
| Quartz 阅读站 | 找文章、读正文、沿文档引用跳转 | 复用 Markdown 解析、过滤、全文搜索、反向链接和静态构建。原文可单独存在 |
| 地图入口 | 从任务到概念，再到证据并返回原视野 | 按稳定 ID 定位，支持折叠、搜索定位和详情。没有正文也能定位节点 |
| 学习工作区 | 合并目标、选择深度、查看学习顺序 | 原始关系和已核关系分开浏览，个人进度保存在本机 |
| 资料入口 | 核对论文、模型版本、项目和机构署名 | 展示证据、核验状态和开放范围，未核实的关系不当作事实 |
| 构建与维护 | 在另一台主机重建相同内容 | 检查实体与关系，生成可重建的索引和静态文件。构建不写回源数据 |

## V3 本地输入

数据根与程序仓库分开。保留根下的 `content/`，把要维护的 V3 包放在 `data/v3/`。也可直接在地图左下角临时加载文件，不会写回本地数据。使用命令行时，`QUARTZ_DATA_DIR` 指向包含 `data/`、`content/` 的完整根目录。切换格式后重启预览。

| 文件 | 约定 |
| --- | --- |
| domains.json | 领域数组，含 id、name 及可选 entry 节点 ID 列表 |
| nodes.jsonl | 每行一个对象，id、name_zh 或 name_en、type。domain 为主入口，可用 domainIds 和 taskIds 扩展。branch、track、intro 属于导航属性 |
| edges.jsonl | 每行 source、relation、target、reason。source 与 target 均为全局 ID |
| entities.jsonl | 每行 id、kind、title 或 name。paper、research_result、repository、software_release、organization_or_team 保留原义 |
| sources.jsonl | 每行 id、kind 及定位信息。支持 reference、implementation、local_reading。candidate_source_link 只显示为待核地址 |
| paths.json（可选） | embodied、training、reading_sequences、systems、experiments 以 nodes 引用已有条目。training_example 为单个对象。具身任务优先使用显式 id，省略时使用 task: 加 stage，改名时请保留原 ID |
| evolution.json（可选） | 事件数组，work、node、paper 引用成果、节点、论文。date 为论文记录日期，change、question 展示研究变化与限制 |

前五个文件必须同时存在。空 JSON 数组写为 `[]`，空 JSONL 可留空。V3 目录存在时，旧七表应缺省或全为空数组。冲突、缺文件、引用损坏时明确报错。V3 目录内的 papers.json 为题录副本，不另建论文对象。翻译草稿、审计、许可和校验文件留在包内供维护者核对，页面不加载它们。跳过旧集合图和计时计划。

先录入领域及节点，再登记来源和研究实体，补充明确的边、任务和演进。最后按资料完整度选填局部图和正文。不要在数据中填写坐标或颜色。保持原 id 和 aliases，正文直接引用 knowledgeIds。type 保留 concept、method、model_case、dataset_case、implementation_case。可另填下文的 kind 细分类。study、deep、implementation 可独立存在。选择题 options 与 answer 引用节点 ID，开放题 answer 是原文。

source_ids 可以引用来源或论文。默认待核；核验时显式填 status、verifiedAt 和 source_ids，来源单独提供 URL 与 locator。review、checked、as_of 不自动提升核验状态。原始关系可用于阅读，只有符合已核规则的边进入已核图。requires 的存储方向为目标到前置；recommended_before 和 contrast 对应建议前置及对比。其余关系保留 uses、extends、applied_to、evaluated_by、variant_of、illustrated_by、documented_by、project、associated_with、implemented_in、reference 的方向和含义。

### 从问题进入正文

- `paths.json` 中的 `reading_sequences` 可给每项填写 `topic`、有序的 `nodes` 和可选的 `hint` 简答。左侧「按问题探索」打开第一个有正文的节点，文章上方保留同一问题的其他入口。标题、定义、英文名、缩写和关联文章标题都可搜索。
- 文章沿用 Quartz Markdown 内链。正文内指向已索引文章的普通点击留在地图中，悬停或聚焦可预览定义。修饰键点击、外链、未收录页面及章节链接保留原行为。用地图左箭头或 Esc 返回阅读位置。建议主文标题与节点名一致，未匹配时采用原索引首篇。
- 对照视图复用 `definition`、`inputs`、`outputs`、`targetSource`、`validation`、`example` 和 `boundary`。双方均缺少的字段省略，单侧缺值显示破折号。显式对照关系只影响候选排序，不自动写入技术关系。
- 节点可选 `experiment`，包含问题字符串 `prompt` 及非空 `cases` 数组。每项填写 `label`、`result` 和 `why` 三个字符串，对应选项、预先算好的结果和解释。只在主文中展示，不执行内容提供的代码。建议在正文中给出推导、数据假设和反例。省略该字段时保持普通阅读。
- 结构与算例的静态版本需重新构建。正文、进度与数据都留在外部数据目录。

### 关系探索与计算

从学习节点点「关系探索」或直接选同名标签。邻居按知识对象去重，选择后能查看关系方向、理由与核验状态。按实际记录的入边和出边查找一条步数最少的浏览路径，排除导航、题录和来源节点。默认优先找不含对比和建议的路径，未连通时会说明回退。可选择按全部关系查找最少步数，或用「排除对比与建议」始终过滤这两类边。「仅已核关系」沿用图索引中的核验状态。浏览路径不会写入前置表，也不代表技术继承或因果链。原有前置依赖视图仍按 requires 计算。

阅读轨迹回到前文时恢复已选文章、算例和滚动位置。节点可选填 `calculator: "attention"`，在主文可推演单查询、双键、单参数的前向计算与反向传播，支持掩码、等值对照、单步更新和有限差分。切换到「张量与显存」显示图块数、张量形状与 FP16 存储估算。仅使用内置算术，固定隐藏维度 768，无额外词元，不读取执行公式或脚本。计算结果不代表实测设备占用。

### 可选局部图

在所属模型或架构记录添加 structure，在模型、任务或训练项添加 workflow。两者均含 nodes 和 edges 两个数组。

- 节点 key 在本图内唯一。refId 引用全局知识，或提供局部 label。重复使用同一知识时分配不同 key。可附 parentKey、inputs 和 outputs 端口名数组、shape、phase。工程步骤可用 stage 和 lane 指定阶段与泳道。
- 边用 from、to 引用局部 key，type 取 data、gradient、update、control。可选 fromPort 和 toPort 必须存在于对应 outputs 和 inputs 中。shape 与 phase 可附在连线上。允许反馈回路，禁止父级环。不将内部连接当作学习依赖。
- 缺少结构时只显示已有机制说明。训练检查点、实验和系统描述不推导执行关系。

### 使用地图

按 / 搜索，空格可组合多个关键词，支持中英文混搜和连字符变体。回车选择排首位的学习节点。侧栏选择索引方式和类型，锁定可保留索引。地图支持拖动、滚轮、键盘聚焦及 Enter 或空格选择。全景图和左侧索引中有正文的学习节点直接进入阅读。领域和任务入口仍可用来定位。清单查看当前图中的路径、建议、证据或步骤，左箭头恢复之前的视野。V3 默认展示原始关系，可选择仅已核关系。原始必修出现环时报告路径，已核图单独计算。

## 兼容七表

下表路径相对于本机数据根目录。结构化输入均为 UTF-8 JSON 数组。字段根据《AI 模型知识地图 · V3 方案 A》2026-12-17 的“节点和证据”“V3 内容与导航”整理。原方案未固定序列化键名，以下为本 fork 的映射约定。

| 输入 | 一条记录代表什么 | 由谁使用 |
| --- | --- | --- |
| `content/` | 一篇 Markdown 正文及其附件 | Quartz 阅读站 |
| `data/concepts.json` | 领域、任务、概念或方法节点 | 导航、详情、学习规划 |
| `data/relations.json` | 一条有方向、有理由的关系 | 六个视图共享 |
| `data/models.json` | 一个具体模型版本 | 模型比较、技术演进 |
| `data/papers.json` | 一项研究成果 | 论文追溯、实验比较 |
| `data/institutions.json` | 一个研究机构 | 成果与署名查询 |
| `data/projects.json` | 一个代码项目 | 实现入口与许可查询 |
| `data/sources.json` | 一份可定位的依据，包括数据集及评测资源 | 核验实体、关系和开放性声明 |

仓库内的 `ai-map/map/` 只放界面代码。索引与页面均从本机数据生成，生成文件不能用作源目录。

## 记录契约

### 标识与引用

- 实体和来源使用全局唯一、不可随改名或移动变化的字符串 `id`。名称、译名、缩写和路径均不作为主键。不同模型版本分别分配 ID。同名歧义由类型、版本与领域消解。
- 实体共用 `title`、`titleEn`、`aliases`（字符串数组）、`status`、`sourceIds`（来源 ID 数组）、`verifiedAt`（核验日）。`status` 取 `stub`、`pending`、`verified`。占位只要求 ID、名称、类型和状态。资料不全保留待核，核验通过才允许计入有效统计。
- 可选正文在 Markdown front matter 通过 `knowledgeIds` 引用一个或多个实体。构建时从可发布文章反查 ID 到页面地址，保留原有文章 ID、正文和链接。隐藏或过滤的文章不生成公开回链。不得将 Markdown 的普通链接或 `depends` 直接转为必修边。
- 核验日期为 YYYY-MM-DD，未知日期用 null。列表无条目时用空数组。核验通过的实体及关系必须有可解析来源和核验日期。来源本身记录原始定位信息，无需递归引用另一条来源。

### 概念与方法

| 字段 | 含义和完整性要求 |
| --- | --- |
| `kind` | domain、task、concept、algorithm、training、math、engineering、architecture、dataset、benchmark。前两类只用于导航 |
| `domainIds`、`taskIds` | 领域和任务 ID 数组，允许跨域，不为了挂接主线而制造关联 |
| `definition`、`problem`、`principle` | 定义、具体问题、工作机制，三者独立 |
| `example`、`failure`、`quiz` | 实例、失效条件或易混点、自测对象。自测同时包含 question 与 answer |
| `learning` | 按目标深度列出 level、requirement。兼容旧 minutes 字段，界面不使用 |
| `core` | 主线及跨领域核心节点补充 flow、assumptions、alternatives、validation |
| `inputs`、`outputs`、`steps` | 算法记录输入输出和有序步骤 |
| `targetSource`、`parameterUpdate` | 训练方法记录监督信号来源和参数更新范围 |
| `symbols`、`application` | 数学节点记录符号及直接用途 |
| `resourceCost`、`diagnostics` | 工程节点记录资源开销和排障证据 |
| `formula`、`code`、`shapes` | 按适用性提供公式、代码、张量维度 |

### 研究实体和证据

- 模型记录 `version`、`releasedAt`、`openness`。开放情况按 paper、trainingCode、weights、data、license 独立记录状态和来源。状态区分公开、受限、未公开、未知。未知不能推断为未公开，能下载不能推断为许可再分发。
- 论文记录 `publishedAt`、`authors`、`baseline`、`change`、`conditions`、`findings`、`limitations`。按作者署名关联 `institutionIds`，不以当前任职推断历史归属。
- 机构记录规范名称和别名，成果列表由署名与已核关系生成。项目记录 `repository`、`revision`、`entrypoint`、`license`。实现入口相对指定版本的仓库根目录。
- 来源记录 `id`、`kind`、`title`、`url`、`locator`、`status`、`verifiedAt`，可附 `zoteroKey`。定位信息明确页码、章节、版本或代码位置。论文实体承载研究结论，来源记录承载核验位置。

### 关系

每条边包含 `from`、`type`、`to`、`reason`、`sourceIds`、`status`、`verifiedAt`。端点用稳定 ID，禁止悬空引用。相同端点、类型和适用深度的重复边合并依据。比较边只存一份，反向查询时复用。

| type | 从起点到终点的含义 |
| --- | --- |
| requires / recommended | 学习目标指向必修 / 建议前置，可附目标深度 level 和前置要求 requiredLevel |
| uses / compares_with | 使用某项技术 / 与另一对象比较 |
| extends | 后继指向有证据的前身，发布时间不构成继承证据 |
| proposes / implements | 论文指向所提方法或模型 / 项目指向实现对象 |
| evaluated_on | 评测对象指向数据集或评测资源 |

七表中只有已核的 requires 构成必修图。必修环须报告完整路径，不能静默删除边。普通引用、相关与比较允许成环。建议关系不能自动升级为必修。

## 六个视图怎样使用同一份数据

| 视图 | 用户操作 | 必要输入与结果 |
| --- | --- | --- |
| 全景 | 展开领域、搜索折叠节点、返回 | 用领域和任务分组，详情显示实例、边界、自测和来源，保留展开状态 |
| 前置依赖 | 选择目标与深度 | 沿 requires 求闭包，按前置优先排序，单列建议项 |
| 关系探索 | 理解概念之间的联系 | 切换中心，检查边的解释和两点间路径 |
| 节点详情 | 阅读关联正文、查看学习材料和来源 | 按需加载所选文章，有结构数据时支持展开模块与筛选流向 |
| 技术演进 | 连续浏览事件，按年份定位 | 依据 extends 和发布时间分别展示继承与时间顺序 |
| 训练工程 | 沿任务查看数据、训练、部署和反馈 | 关联任务与方法，展示输入输出、更新范围、成本和验证证据 |
| 前沿追踪 | 连续浏览，按成果、机构或时间筛选 | 串联论文、模型、代码、来源及开放情况，显示基线与限制 |

六视图共用同一份索引。无数据时显示空状态。索引条数包含学习节点、实体、来源以及领域和任务导航，不代表核验完成数量。

## 构建与迁移约定

1. 继续使用 Quartz 自带的构建入口。在内容过滤后关联实体与可见文章，按稳定 ID 生成页面链接和独立图谱索引。保留文档链接图、全文搜索与文章导航。全量与增量构建必须读取相同的输入，外部数据目录变化也需要触发更新。
2. 提供可直接离线打开的地图和由本机 HTTP 服务托管的完整阅读站。地图依赖随产物分发，跨页跳转相对站点路径解析。在新的主机上使用架构仓库、锁文件和单独迁移的本机数据重建。不得写入绝对主机路径。
3. 个人记录按稳定 ID 保存掌握级别及计划。跨主机通过带格式版本的 JSON 显式导出和导入，未知 ID 及冲突需提示。个人记录不得进入公开索引、网页产物或仓库提交。
4. 本机进度读取有效 v1，写入 v2 时保留等级和目标，增加 favorites、recent，不再输出旧时间字段。临时库的进度只在当前页面有效。

## 正文阅读与增量预览

在仓库外的数据根目录下创建 `content/主题/文章.md`。下面的 ID 需替换为数据中实际存在的节点 ID。

```markdown
---
title: 文章标题
knowledgeIds: ["node-id"]
---

文章正文
```

- `npx quartz build --serve` 首次启动生成阅读站，默认只监听本机回环地址。打开 `http://localhost:8080/map.html`，点击有正文的学习节点，或在条目速览中点「展开阅读」。一篇文章可以关联多个节点，一个节点有多篇文章时可以切换。详情页按需读取 Quartz 正文，以统一主题连续滚动。章节选择器跟随当前文章，审校与版本默认折叠。正文仅保留安全的阅读元素，交互组件可通过「独立打开」使用。
- 保存 Markdown 后，Quartz 增量处理变更。只改正文时复用地图和两份索引，当前正文自动刷新。新增、删除、改名或调整关联时更新 `static/mapArticles.json`。修改知识数据时更新 `static/knowledgeIndex.json` 并通知地图重新加载。未知节点 ID 会使索引更新失败，修复后再次保存即可。
- `--serve` 生成的地图需要预览服务。离线使用前先停止预览，再运行 `npx quartz build`，保留相同的 `QUARTZ_DATA_DIR` 与 `--config` 参数。导出时正文随地图内嵌，复制整个 `site/` 才能保留独立页面和附件。两种模式共用输出目录。已有私人配置时可通过 `--config /绝对路径/reader.yaml` 指定。

### 阅读与系统结构

主文沿用节点的 quiz、inputs、outputs、targetSource 和 validation 构建可展开的自测和检查说明。段落中已关联到概念的首个链接可就地查看定义、实例与边界。概念对照复用当前范围内的对照关系与各自的 sourceIds，来源仅表示条目关联，不表示已核验。系统结构从 paths.json 读取 embodied、systems 和 reading_sequences。节点可以跨组重复出现，组内次序不生成依赖关系。
