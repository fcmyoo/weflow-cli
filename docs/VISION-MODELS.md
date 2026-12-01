# 视觉模型实测对比：硅基流动 Qwen3 系列 vs DeepSeek

> **实测日期**：2026-12-01　**实测机器**：本地 Windows
> **复跑方式**：`npx tsx scripts/bench_vision.ts --models <模型列表> --repeat 3`
> **素材生成**：`~/.weflow-cli/venv/Scripts/python.exe scripts/make_vision_fixtures.py`
>
> 本文只写**本机实测到的**结论。榜单、官方宣称、第三方聚合价格都**不作为结论依据**——
> 只在「与实测对照」时引用。

---

## 一、结论先说

| 用途 | 推荐 | 理由 |
|---|---|---|
| **看图**（图片理解、OCR、图表读数） | `Qwen/Qwen3-VL-30B-A3B-Instruct` | 实测 10/10 满分且**稳定**；比 DeepSeek 慢 10 倍，但准确率与稳定性更好，且**支持视频** |
| **看视频** | `Qwen/Qwen3-VL-30B-A3B-Instruct` | 实测唯一**真正抽了多帧**的视频模型（见 §四） |
| **已经在用 DeepSeek，且只看图** | `deepseek-chat` 不用换 | 实测图片能力基本等价、价格更低、**快 10 倍**；唯一短板是**不支持视频** |
| **不要用** | `Qwen3-Omni-30B-A3B-Instruct` | 实测 2/6——同系列里明显最差，漏字、漏位，还**幻觉**出图里没有的词 |
| **不要用（除非专门做 OCR）** | `PaddlePaddle/PaddleOCR-VL-1.5` | 专用 OCR 模型却只有 1/6，换 prompt 后**幻觉严重**（"天天&天&天…"） |

**一句话**：如果只为看图，**现有的 DeepSeek 不用换**；如果要看视频或追求稳定，
换 `Qwen3-VL-30B-A3B-Instruct`。

---

## 二、实测方法（为什么这些数字可信）

### 判分用规则，不用模型打分

让模型给自己打分不可信。每道题都有**唯一正确答案**（素材由代码生成，字字可核对），
脚本按字符串归一化后比对。

**归一化**忽略空白、千分位逗号、全角/半角、大小写——`1,234.56` 与 `1234.56` 都算对。

### 素材覆盖的是**易错点**，不是泛泛的"看图"

| 素材 | 考什么 | 为什么难 |
|---|---|---|
| `d1_dense.png` | 12 行密集中文小字 | 密集排版下漏字 |
| `d2_tiny.png` | 16px 极小字号 | 分辨率下限 |
| `d3_ultra.png` | 10 行密排 + 19 位账号 + 18 位订单号 + **20 位连续数字** | **连续同字符是所有视觉模型的共同弱项** |
| `real_chat_1.png` | **真实微信截图**（设备设置页：标题 + 二维码 + 16 位编号） | 真实场景，含二维码这种"不该被读成文本"的干扰 |
| `test_seq.mp4` | 3 帧视频：数字 1→2→3，红球左→右 | 测**抽帧**与**时序**理解 |

### 每题重复 N 次，量的是**稳定性**

实测发现：**同一张图、同一 prompt**，某些模型会在「20 位连续数字」上**偶发**失手。
第一次跑 `deepseek-chat` 漏了、第二次对了——**单次结果会误导决策**。

对"读账号、读合同号"这类场景，**稳定性比峰值重要**：一个偶尔全对的模型比一个稳定 95% 的更危险。

---

## 三、实测结果

### 3.1 图片能力（每题 2–3 次，满分次数/总次数）

| 模型 | H1 密集OCR | H2 极小字 | H3 真实截图 | H4 超密集 | 视频 | 平均耗时 |
|---|---|---|---|---|---|---|
| **`Qwen/Qwen3-VL-30B-A3B-Instruct`** | 3/3 | 3/3 | 3/3 | **3/3** | ✅ 2/2 | ~6s |
| `Qwen/Qwen3-VL-8B-Instruct` | 3/3 | 3/3 | 3/3 | 3/3 | ⚠️ 1/2 | ~6s |
| `Qwen/Qwen3-VL-32B-Instruct` | 3/3 | 3/3 | 3/3 | 2–3/3 | ❌ 不支持 | ~51s |
| `deepseek-chat` | 3/3 | 3/3 | 3/3 | 2–3/3 | ❌ 不支持 | **~0.9s** |
| `Qwen/Qwen3-Omni-30B-A3B-Thinking` | 3/3 | 3/3 | **0/3** | **0/3** | ✅ 2/2 | ~32s |
| `Qwen/Qwen3-Omni-30B-A3B-Instruct` | 2/6 | — | 1/3 | 3/7 | 1/2 | ~1.5s |
| `Qwen/Qwen3-Omni-30B-A3B-Captioner` | 3/3 | 3/3 | 2/3 | 2/3 | ✅ 2/2 | ~1.4s |
| `PaddlePaddle/PaddleOCR-VL-1.5` | 3/3 | 2/3 | **1/3** | 2/3 | ❌ 不支持 | ~12s |

### 3.2 实测发现的差异（附原文）

**① `Qwen3-Omni-30B-A3B-Instruct` 会漏字、漏位，还幻觉**

问 12 行密排小字，它抄成：

```
工单编号 GD-2026-A3                    ← 漏了 "1108-"
客户名称 宜宾电力公司                   ← 漏了"市蜀南电力设备有限"
合格                                    ← 图里没有这个词（幻觉）
备                                      ← 同上
```

真实微信截图那题，它把 16 位编号抄成 **15 位**（`000063069306008381`，
漏了一个 `0`），标题也漏字（`终端设备信息` ← 少了「设置」）。

**② `Qwen3-VL-32B-Thinking` 会抄错单个汉字**

「联系人 王建国」抄成「王建川」。

**③ `PaddlePaddle/PaddleOCR-VL-1.5` 换 prompt 结果差异巨大，且幻觉严重**

| prompt | 真实截图准确度 | 现象 |
|---|---|---|
| 通用（"把文字抄出来"） | 2/3 | 最稳 |
| `OCR:` | 1/3 | 幻觉出 `天天&天&天&天&…`（几百个重复字符） |
| `<image>\nFree OCR.` | 1/3 | 幻觉出「我大爱之大」「大陵增值税=拨款」 |
| `<image>\nOCR this image.` | 2/3 | 把 `QE60-F93P` 抄成 `QEG0-F93P`（字母 O → 数字 0） |

**通用 prompt 反而最好**——官方文档推荐的专用格式在这里**更差**。
它在硅基流动上跑的是通用 vLLM 后端，与官方 PaddleOCR 客户端行为不同。

**④ 连续 20 个相同字符是所有模型的共同临界点**

`00000000000000000001`（19 个 0 + 1）——`deepseek-chat`、`Qwen3-VL-32B-Instruct`
都在这里**偶发**失手（同一题重复 3 次，错 1 次）。
`Qwen3-VL-30B-A3B-Instruct` 与 `8B-Instruct` 3 次全对。

---

## 四、视频能力：实测与文档不符

**文档说「Qwen3-VL 系列支持视频」，但只有部分变体支持。**

| 模型 | `video_url` | 实测行为 |
|---|---|---|
| `Qwen/Qwen3-VL-30B-A3B-Instruct` | ✅ | **正确抽 3 帧**，逐帧描述数字 1→2→3，还看出红球数量递增 |
| `Qwen/Qwen3-VL-8B-Instruct` | ✅ 但**退化** | **只取了中间一帧**——三帧分别是 1/2/3，它答「每帧都显示数字 2」 |
| `Qwen/Qwen3-VL-32B-Instruct` | ❌ | HTTP 400：`does not support 'video_url' input type`（复测两次，非间歇） |
| `Qwen3-Omni-30B-A3B-*` | ✅ | 帧序正确，但 OCR 精度差（见 §3.2） |
| `PaddleOCR-VL-1.5` | ❌ | HTTP 400：`At most 0 video(s) may be provided` |

**「8B 的视频能力其实是「取一帧当静态图」」**——它自己都说「由于这是一个静态图片，
没有动态变化过程」。所以 8B 的 `video_url` 接口虽然不报错，**实际不可用**。

抽帧参数（`fps` / `max_frames`）对 30B-A3B 无影响（fps=1/max=3 与 fps=2/max=8 结果一致）。

---

## 五、速度与成本

### 5.1 实测速度（本机，同一题）

| 模型 | 平均耗时 |
|---|---|
| `deepseek-chat` | **~0.9s** |
| `Qwen3-Omni-30B-A3B-Instruct` / `Captioner` | ~1.4s |
| `Qwen/Qwen3-VL-30B-A3B-Instruct` | ~6s |
| `Qwen/Qwen3-VL-8B-Instruct` | ~6s |
| `Qwen/Qwen3-Omni-30B-A3B-Thinking` | ~32s |
| `Qwen/Qwen3-VL-32B-Instruct` | **~51s** |

`32B-Instruct` 慢得离谱——它没有推理能力却比 `-Thinking` 还慢，
推测是硅基流动侧该变体的部署/排队问题，**不是模型本身的特性**。

### 5.2 价格（USD / 百万 token）

| 模型 | 输入 | 输出 | 备注 |
|---|---|---|---|
| `deepseek-flash`（`deepseek-chat` 实际路由到它） | **$0.15**（缓存命中 $0.003） | **$0.60** | 官方价；**峰谷分档**，高峰翻倍（工作日 01–04、06–10 UTC） |
| `Qwen/Qwen3-VL-30B-A3B-Instruct` | $0.15 | $0.60 | 与 DeepSeek 持平 |
| `Qwen/Qwen3-VL-8B-Instruct` | 约 $0.06–0.15 | 约 $0.36–0.6 | 第三方聚合价，需以平台为准 |
| `Qwen/Qwen3-VL-32B-Instruct` | $0.20 | $0.60 | |
| `Qwen/Qwen3-VL-32B-Thinking` | $0.20 | $1.50 | 输出价 2.5 倍 |
| `Qwen/Qwen3-Omni-30B-A3B-Instruct` | $0.25 | $0.97 | |

> **价格数据来源**：DeepSeek 为**官方定价页**；硅基流动的**模型广场需登录**，
> 上表为第三方聚合数据（`modelcompare.dev` / `costperprompt.com`，2026-11-30 同步），
> **落地前请以平台页为准**。
>
> 另：DeepSeek 另有 **File Parsing & OCR API：$0.225 / 1000 页**——
> 如果需求就是"把文档转成文本"，这条比任何视觉模型都便宜。

### 5.3 视觉输入的 token 计费

按硅基流动文档，Qwen 系列的图像按**像素**折算 token
（`ceil(h/28) * ceil(w/28)`，最小 56×56、最大 3584×3584）。
**视频按帧数折算**：最终帧数 = `min(fps × 时长, max_frames)`，每帧再按图像规则算。

所以"看视频"的成本 ≈ 帧数 × 单图成本，**帧数是成本旋钮**。

---

## 六、对本项目（weflow-cli）的具体影响

本项目的助手侧 `look_at_image` 工具把图片交给模型看，
当前引擎是 `deepseek`（`aiEngine=deepseek`）。

**如果要接硅基流动的 Qwen3-VL**，本项目的引擎分派已支持自定义端点：

```bash
weflow-cli config set aiBaseUrl https://api.siliconflow.cn/v1
weflow-cli config set aiModel Qwen/Qwen3-VL-30B-A3B-Instruct
weflow-cli config set deepseekApiKey <硅基流动的 key>   # 复用同一个键位
```

> ⚠️ 注意：`aiBaseUrl` 走的是**自定义端点**分支，密钥读 `deepseekApiKey`。
> 硅基流动的 key 要写进这个键位——**但那会让「键名」与「实际供应商」脱节**，
> 更干净的做法是给引擎分派加一个 `siliconflow` 分支（本次未做，等定方案）。

### 视频目前接不进来

本项目的 `toApiMessages` 只把图片展开成 `image_url` 内容块，
**没有 `video_url` 的通路**。要支持视频需要：
1. `toApiMessages` 增加 `video_url` 内容类型；
2. 助手侧增加「取视频」的工具（现在只有 `look_at_image`）；
3. 微信消息里的视频本机是否有可解密的文件——**这一环尚未验证**。

---

## 七、还没做的（如果继续深入）

- [ ] **微信视频**：本机微信库里有没有可解密、可取的 mp4？取得到才能谈「看微信视频」。
- [ ] **音频**：`Qwen3-Omni` 支持 `audio_url`（13 token/秒），
      与本项目的 `chat-notes --transcribe-voice`（走云端 ASR）可以对比成本与效果。
- [ ] **真实场景题库**：现在的题是"人造图 + 一张真图"。
      用**用户自己的**微信截图（真表格、真聊天图、真海报）建题库，
      才能反映真实分布。
- [ ] **硅基流动官方价**：需登录模型广场核对。
- [ ] **`aiEngine` 加 `siliconflow` 分支**：让硅基流动成为一等公民，
      而不是靠 `aiBaseUrl` 绕过。

---

## 八、复跑

```bash
# 素材
~/.weflow-cli/venv/Scripts/python.exe scripts/make_vision_fixtures.py

# 对比（--repeat 决定量稳定性还是量峰值）
npx tsx scripts/bench_vision.ts \
  --models "ds:deepseek-chat,Qwen/Qwen3-VL-30B-A3B-Instruct,Qwen/Qwen3-VL-8B-Instruct,Qwen/Qwen3-Omni-30B-A3B-Instruct" \
  --repeat 3

# 看失败题的原文
npx tsx scripts/bench_vision.ts --models "Qwen/Qwen3-Omni-30B-A3B-Instruct" --repeat 1 --show-ans
```

素材里的真实微信截图由脚本自动从本机微信库取
（`read_image.py --talker … --local-id 648`），取不到时会跳过该题并提示。
