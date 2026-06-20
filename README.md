# lupingAuto — 智能网页录屏

**说出你想达成的目标，AI 自动完成网页操作并录制全过程**——无需手写点击脚本。

例如：「完成注册」「登录后下单」「浏览产品介绍并选中核心功能说明」

## 核心能力

- **目标驱动**：自然语言描述目标，AI 自动观察页面、点击、输入、选择
- **自动跟焦**：录屏画面自动缩放并聚焦到当前操作区域
- **测试数据注入**：注册/登录等场景，提供邮箱密码等数据即可
- **全程录屏**：输出 WebM 视频，记录完整操作过程

## 快速开始

```bash
npm install

# 1. 配置 AI（复制 .env.example 为 .env，填入 API Key）
copy .env.example .env

# 2. 一句话开始录屏
npm run record -- auto -u https://your-site.com/register -g "完成用户注册"

# 3. 或用手写配置文件（可附带测试数据）
npm run record -- auto -f goals/register-example.yaml
```

视频输出到 `output/` 目录。

## 使用方式

### 方式一：命令行直接说目标

```bash
npm run record -- auto \
  -u https://example.com/register \
  -g "完成注册流程，填写所有必填项并提交" \
  --name my-registration
```

### 方式二：配置文件（推荐，可带测试数据）

`goals/my-task.yaml`：

```yaml
url: https://your-site.com/register
goal: 完成用户注册，填写表单并提交，直到看到成功提示

data:
  用户名: demo_user
  邮箱: demo@example.com
  密码: DemoPass123!
  确认密码: DemoPass123!

maxSteps: 25    # 最多操作步数
slowMo: 150     # 操作放慢，录屏更清晰
```

```bash
npm run record -- auto -f goals/my-task.yaml
```

## AI 配置（DeepSeek）

1. 在 [DeepSeek 开放平台](https://platform.deepseek.com/api_keys) 创建 API Key
2. 编辑项目根目录 `.env`：

```env
DEEPSEEK_API_KEY=sk-你的密钥
OPENAI_BASE_URL=https://api.deepseek.com/v1
OPENAI_MODEL=deepseek-chat
OPENAI_VISION=false
```

3. 直接运行：

```bash
npm run record -- auto -u https://你的网站.com/register -g "完成用户注册"
```

> DeepSeek 通过页面元素列表（按钮、输入框文字等）理解页面，不发送截图，对大多数表单/注册流程足够使用。

### 其他厂商

| 厂商 | BASE_URL | 模型 | 视觉 |
|------|----------|------|------|
| DeepSeek | `https://api.deepseek.com/v1` | `deepseek-chat` | 否 |
| OpenAI | `https://api.openai.com/v1` | `gpt-4o` | 是 |
| 通义千问 | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen-vl-max` | 是 |

## 工作原理

```
你说目标 → 打开网页 → 循环：
  ① 抓取页面可交互元素（按钮、输入框、链接…）
  ② 截图 + 元素列表发送给 AI
  ③ AI 决定下一步（点哪里、输入什么）
  ④ 自动跟焦执行操作
  ⑤ 直到 AI 判断目标完成
→ 输出录屏视频
```

## CLI 参数

```bash
npm run record -- auto [选项]

  -u, --url <url>       起始网页
  -g, --goal <text>     要完成的目标
  -f, --file <file>     目标配置文件 (YAML)
  -o, --output <dir>    输出目录
  --max-steps <n>       最大步数（默认 30）
  --model <name>        指定 AI 模型
  --no-vision           不发送截图（纯文本模型）
  --name <string>       视频文件名
```

## 局限说明

- **验证码/短信验证**：无法自动完成，会提示 `blocked` 并保存已录制部分
- **复杂 SPA / iframe**：部分内嵌页面可能识别不全
- **需要登录的页面**：在 `data` 中提供账号密码，或在 goal 中说明

---

## 进阶：精确脚本模式（可选）

如果你需要完全可控的操作序列，仍可使用 YAML 脚本模式：

```bash
npm run record -- record -s scenarios/example.yaml
```

详见 `scenarios/example.yaml`。

## 许可

MIT
