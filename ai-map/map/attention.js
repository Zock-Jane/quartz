// One query with a scalar input and projection W = [w, 0]. K and V stay fixed.
const scale = Math.SQRT2
const key = Math.log(3)
const rate = 0.1
const initial = { w: 1, second: 8, target: 2, masked: false }

export function attentionPass({ w, second, target, masked }) {
  const query = scale * w
  const score = (query * key) / scale
  const p = masked ? 1 : 1 / (1 + Math.exp(-score))
  const y = 2 * p + second * (1 - p)
  const error = y - target
  const loss = error ** 2 / 2
  const dp = error * (2 - second)
  const ds = dp * p * (1 - p)
  const dq = (ds * key) / scale
  return { query, score, p, y, error, loss, dp, ds, dq, dw: dq * scale }
}

function fmt(x) {
  if (x === 0) return "0"
  return Math.abs(x) < 0.0001 ? x.toExponential(2) : String(+x.toFixed(4))
}

export function traceLab(state, { el, button }) {
  const section = el("section", null, "trace")
  section.setAttribute("aria-label", "注意力计算图")
  const title = el("div", null, "trace-title")
  const mode = el("div", null, "trace-switch")
  title.append(el("strong", "跟算一次注意力"), mode)
  const forward = button("前向", () => change({ backward: false, step: 0 }))
  const backward = button("反向", () => change({ backward: true, step: 4 }))
  mode.append(forward, backward)
  const lead = el(
    "p",
    "一条查询在两个杯子间分配权重。红杯的值固定为 2，蓝杯的值可调。只训练查询投影的一个参数 w。",
  )
  const inputs = el("div", null, "trace-knobs")
  const knobs = []
  for (const [field, text, min, max, step] of [
    ["w", "投影权重 w", -6, 6, "any"],
    ["second", "蓝杯的值", 0, 10, 1],
    ["target", "目标 t", 0, 10, 1],
  ]) {
    const label = el("label"),
      value = el("b")
    const control = el("input")
    control.type = "range"
    control.min = min
    control.max = max
    control.step = step
    control.setAttribute("aria-label", text)
    control.oninput = () => change({ [field]: control.valueAsNumber, previous: null })
    label.append(text, value, control)
    inputs.append(label)
    knobs.push({ field, value, control })
  }
  const actions = el("div", null, "trace-actions")
  const mask = el("input")
  mask.type = "checkbox"
  mask.onchange = () => change({ masked: mask.checked, previous: null })
  const label = el("label")
  label.append(mask, "屏蔽蓝杯")
  actions.append(
    label,
    button("两个值相同", () =>
      change({ ...initial, second: 2, target: 5, previous: null, step: 2, backward: true }),
    ),
    button("重置", () => change({ ...initial, previous: null, step: 2, backward: false })),
  )
  const weights = el("div", null, "trace-weights")
  const red = el("span"),
    blue = el("span"),
    bar = el("div"),
    fill = el("div")
  bar.append(fill)
  weights.append(red, blue, bar)
  const path = el("div", null, "trace-path")
  path.setAttribute("aria-label", "选择计算步骤")
  const stages = ["查询", "打分", "权重", "输出", "损失"].map((label, i) => {
    const b = button(null, () => change({ step: i }))
    b.append(el("span", label), el("strong"), el("small"))
    path.append(b)
    return b
  })
  const explanation = el("div", null, "trace-detail")
  const formula = el("code"),
    text = el("p"),
    code = el("code")
  explanation.append(formula, text, code)
  const update = el("div", null, "trace-update")
  const stepButton = button("更新一次 w", () => {
    const result = attentionPass(state.trace)
    change({ w: state.trace.w - rate * result.dw, previous: result.loss, backward: true, step: 0 })
  })
  const summary = el("output")
  summary.setAttribute("aria-live", "polite")
  update.append(summary, stepButton)
  const note = el("small", null, "trace-note")
  const check = el("details")
  const difference = el("code")
  check.append(
    el("summary", "用有限差分核对梯度"),
    el(
      "p",
      "把 w 向两边各挪 0.00001，分别计算损失。两次损失之差除以总位移，近似得到斜率。这里用未舍入的数值计算。",
    ),
    difference,
  )
  function change(patch) {
    const config = (state.trace = {
      ...initial,
      step: 2,
      backward: false,
      ...state.trace,
      ...patch,
    })
    const { w, second, target, masked, backward: reverse, step, previous } = config
    const { query, score, p, y, error, loss, dp, ds, dq, dw } = attentionPass(config)
    for (const { field, value, control } of knobs) {
      control.value = config[field]
      value.textContent = fmt(config[field])
      control.setAttribute("aria-valuetext", value.textContent)
    }
    mask.checked = masked
    forward.setAttribute("aria-pressed", !reverse)
    backward.setAttribute("aria-pressed", reverse)
    red.textContent = "红杯 " + (100 * p).toFixed(1) + "%"
    blue.textContent = "蓝杯 " + (100 * (1 - p)).toFixed(1) + "%"
    fill.style.width = p * 100 + "%"
    const values = reverse ? [dq, ds, dp, error, 1] : [query, score, p, y, loss]
    const letters = ["q₁", "s₁", "p", "y", "L"]
    path.classList.toggle("backward", reverse)
    for (const [i, b] of stages.entries()) {
      b.setAttribute("aria-pressed", i === step)
      b.children[1].textContent = fmt(values[i])
      b.children[2].textContent = (reverse ? "∂L/∂" : "") + letters[i]
      b.title = (reverse ? "反向 · " : "前向 · ") + b.firstChild.textContent
    }
    const row = (
      reverse
        ? [
            [
              "∂L/∂q₁ = " +
                fmt(ds) +
                " × ln(3) / √2 = " +
                fmt(dq) +
                "\n∂L/∂w = " +
                fmt(dq) +
                " × √2 ≈ " +
                fmt(dw),
              "第一维查询来自固定输入 √2 乘以 w。把来自打分的梯度再乘以输入，得到参数梯度。第二维固定为零。",
              "dq1 = ds1 * log(3) / sqrt(2)\ndw = dq1 * sqrt(2)",
            ],
            [
              "∂L/∂s₁ = " + fmt(dp) + " × " + fmt(p) + " × " + fmt(1 - p) + " ≈ " + fmt(ds),
              masked
                ? "只剩下一个可见对象，归一化后它的权重恒为 1。改变打分也改变不了输出。"
                : "固定蓝杯分数时，红杯权重对自身分数的导数是 p(1−p)。权重接近 0 或 1 时，这条梯度路径会变弱。",
              "ds1 = dp * p * (1 - p)",
            ],
            [
              "∂L/∂p = " + fmt(error) + " × (2 − " + second + ") = " + fmt(dp),
              second === 2
                ? "两个值都等于 2。无论怎样分配权重，输出都等于 2。即使预测错了，仅调查询也无法降低损失。"
                : "红杯增加一份权重时，蓝杯会减少同样一份。所以这一局部导数是两个值之差，已经包含两条贡献。",
              "dp = dy * (2 - v_blue)",
            ],
            [
              "∂L/∂y = y − t = " + fmt(y) + " − " + target + " = " + fmt(error),
              "平方损失对输出求导得到带符号误差。它告诉我们输出应该升高还是降低，仍需继续传回 w。",
              "dy = y - target",
            ],
            [
              "∂L/∂L = 1",
              "从最终的标量损失开始。每经过一个运算，就把传来的梯度乘以这个运算的局部导数。",
              "loss.backward()",
            ],
          ]
        : [
            [
              "Q = √2 × [w, 0] = [" + fmt(query) + ", 0]",
              "用一个标量输入 √2 和形状为 1 × 2 的投影矩阵得到二维查询。调整 w 只影响查询的第一维。",
              "Q = [[sqrt(2) * w, 0]]",
            ],
            [
              "s₁ = (" +
                fmt(query) +
                " × ln 3 + 0 × 0) / √2 ≈ " +
                fmt(score) +
                "\ns₂ = " +
                (masked ? "−∞（已屏蔽）" : "0"),
              "两个键为 [ln 3, 0] 和 [0, 1]。查询与它们分别做点积。键有两维，所以除以 √2。",
              "scores = (Q @ K.T) / sqrt(2)" + (masked ? "\nscores[0, 1] = -inf" : ""),
            ],
            [
              masked
                ? "softmax([s₁, −∞]) = [1, 0]"
                : "p = exp(" + fmt(score) + ") / (exp(" + fmt(score) + ") + 1) ≈ " + fmt(p),
              masked
                ? "蓝杯的分数被设为负无穷，指数为零，红杯获得全部权重。"
                : "把两个分数转成总和为 1 的非负权重。初始 w = 1 时，红、蓝的指数得分为 3 和 1。",
              "p = softmax(scores, dim=-1)[0, 0]",
            ],
            [
              "y = " + fmt(p) + " × 2 + " + fmt(1 - p) + " × " + second + " ≈ " + fmt(y),
              "看值向量中的一个分量。权重决定各取多少信息，这个输出还要交给后续网络处理。",
              "y = p * 2 + (1 - p) * v_blue",
            ],
            [
              "L = (" + fmt(y) + " − " + target + ")² / 2 ≈ " + fmt(loss),
              "用目标值监督这个输出。先除以 2 可以抵消求导时的系数 2。切换到反向，从损失追到参数。",
              "loss = (y - target)**2 / 2",
            ],
          ]
    )[step]
    formula.textContent = row[0]
    text.textContent = row[1]
    code.textContent = row[2]
    const next = w - rate * dw
    stepButton.disabled = dw === 0 || Math.abs(next) > 6
    summary.textContent =
      "损失 " + (previous != null ? fmt(previous) + " → " : "") + fmt(loss) + "　∂L/∂w = " + fmt(dw)
    note.textContent =
      dw === 0
        ? loss === 0
          ? "已达到目标，当前梯度为零。"
          : "损失仍大于零，但 w 的梯度为零。试着取消屏蔽或让两个值不同。"
        : stepButton.disabled
          ? "下一步超出滑块范围，请调小权重。"
          : "学习率 0.1　下一步 w = " + fmt(w) + " − 0.1 × (" + fmt(dw) + ") ≈ " + fmt(next)
    const h = 1e-5
    const numeric =
      (attentionPass({ ...config, w: w + h }).loss - attentionPass({ ...config, w: w - h }).loss) /
      (2 * h)
    difference.textContent =
      "有限差分 " +
      numeric.toFixed(7) +
      "　反向传播 " +
      dw.toFixed(7) +
      "　绝对差 " +
      Math.abs(numeric - dw).toExponential(2)
  }
  section.append(title, lead, inputs, actions, weights, path, explanation, update, note, check)
  change({})
  return section
}
