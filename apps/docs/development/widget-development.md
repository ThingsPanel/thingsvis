# Widget 开发总览

## 在线自定义组件

打开 Studio 看板，点击组件搜索框右侧的 **＋**。登录后可以直接描述需求，例如“做一张温度卡，显示一位小数，超过 80 °C 变红”。新建时默认留空。也可以选用循环泵、温度、液位或负载示例，切换到「源码」修改 TypeScript。示例中的数值为模拟数据。

在左侧「AI 助手 → 模型设置」中，系统默认使用管理员配置的模型。「测试连接」用一条固定的 JSON 请求验证模型响应，不发送看板内容。也可切换「个人配置」，填写 DeepSeek 模型名和个人 API Key，点「验证并保存」。个人设置仅当前账号可用，生成组件、编辑和生成看板都使用此配置。恢复系统默认会删除个人密钥。

**使用本地 AI**：在需求框输入描述，按需选择物模型字段，点击「复制提示词」交给自己的 AI。修改已有组件时，提示词包含当前源码和属性默认值。所选字段只包含临时键名、名称、类型和单位，参考图需要另行发送。保留当前编辑页和字段选择，点击「粘贴结果」，粘贴完整 JSON，选择「应用并预览」。此流程不调用在线生成接口，无需配置模型。校验失败会保留原草稿，成功后也可以撤销。

1. 在「源码 → 属性定义」维护字段。每项包含唯一的英文键名 `key`、显示名 `label`、类型 `kind`、匹配类型的默认值 `value` 与是否允许绑定的布尔值 `bind`。支持 string、number、boolean、color，颜色用六位十六进制值。
2. 在右侧「数据绑定」中选取已有的数据源和字段。未绑定的字段使用默认值。已绑定但缺少数据时，代码需处理 `null`。模拟状态只影响预览，切换到绑定数据后再核对读数。
3. 点击「保存到组件库」，返回画布后从「自定义」拖入。单击组件名称可继续编辑。通过「版本记录 → 载入」取回历史版本，再保存为新版本。画布中的旧实例保留拖入时的源码快照和绑定，需要更新时重新拖入。
4. 登录用户的组件按租户和个人账号保存。访客可以使用本地 AI、源码编辑和浏览器本地组件库。不同看板的数据源标识可能不同，复用时请检查绑定。

例如，先在属性定义中添加一个可绑定的数值字段。

```json
[{"key":"value","label":"温度","kind":"number","value":26.5,"bind":true}]
```

再在 index.ts 中实现渲染函数。

```ts
function render(p: { value: number | null }, width: number, height: number): string {
  const value = p.value == null ? '—' : Number(p.value).toFixed(1)
  const color = p.value != null && p.value > 80 ? '#dc2626' : '#6965db'
  return `<div style="color:${color};font-size:${height / 4}px">${value} °C</div>`
}
```

编辑器在 Worker 中用 QuickJS 执行同步渲染函数。函数返回带 CSS 的 HTML 或内联 SVG 字符串，输出在禁用脚本的沙箱内展示。可使用内置图片 `asset:pump`。不支持导入 npm 包、访问宿主 DOM、外部网络或直接下发设备命令。源码会随看板一同保存和分享，请勿写入凭据。

### 参考图、物模型与看板

- 在组件编辑器中点「参考图」选择 PNG、JPEG 或 WebP 图片，最大 10 MB。发送时浏览器会将图片压缩为 JPEG 并交给模型。请先遮盖敏感内容。无需填写文字也可以生成。
- 「物模型」可选已加载的设备遥测、属性及当前数据源中的标量字段，最多 12 项。提交字段标签、类型和单位，使用临时键名在本地对应实际绑定。生成后在右侧核对字段与单位。
- 在组件库中点「创建副本」可独立编辑。也可在画布上选一个组件点「复制并编辑」。原生组件修改属性 JSON，在线组件修改 TypeScript。按住 Shift 选择多项，点「保存组合」可复用布局，最多 64 项。组合不复制事件和数据源配置。在目标项目中创建副本，按需更换字段，再拖入画布。
- 在组件搜索框下点「生成看板」，输入需求、选取字段，检查布局后点「添加到画布」。已有内容会保留，可能发生重叠。支持标题和最多 12 张数值卡、仪表、折线图或柱状图。数值卡和仪表可自动绑定，未绑定项标有「示例」，请在接入实际数据后更新标题。

### 服务端配置

- 部署前构建 `@thingsvis/schema`，按顺序将 `apps/server/prisma/migrations/20261222000100_online_widgets/migration.sql` 和 `20261222000200_widget_ai_settings/migration.sql` 应用于目标 PostgreSQL 库，再生成 Prisma Client。已经通过项目的 db push 流程建表的环境无需重复执行 SQL。
- 模型通过服务端配置。默认可设置 `DEEPSEEK_API_KEY`，使用 `deepseek-flash`。更换模型时，参考图需要模型支持图片输入。自定义兼容 Chat Completions 与 JSON 输出的服务时，同时设置 `AI_BASE_URL`、`AI_MODEL`、`AI_API_KEY`。基础地址不含 `/chat/completions`。AI 请求包含用户需求，修改时还包含当前组件源码和字段定义，平台不附带数据源配置、登录令牌和实时采样。
- 个人密钥加密存入服务端数据库。建议设置独立、固定的随机 `AI_SETTINGS_SECRET`（至少 32 个字符），未设置时使用 `AUTH_SECRET`。更换加密密钥后个人用户需要重新输入 API Key。生产环境请将 ThingsVis API 与编辑器部署在同一 HTTPS 来源下。
- 静态部署需一并提供构建产物中的 Worker、WASM 和 `widget-pump.webp`。使用较严格的 CSP 时需允许从本站加载 Worker 和运行 WebAssembly。

## 原生 SDK 开发

ThingsVis 当前推荐的 Widget 开发方式是：

1. 用 `vis-cli` 生成脚手架
2. 在 `schema.ts` 中定义属性结构
3. 在 `controls.ts` 中定义属性面板
4. 用 `defineWidget` 实现渲染逻辑
5. 在 Studio 中联调

## 第一步：创建 Widget

```bash
pnpm vis-cli create <category> <name>
```

例如：

```bash
pnpm vis-cli create chart line-chart
```

## 第二步：理解生成结构

脚手架通常会生成这些核心文件：

- `src/schema.ts`
- `src/controls.ts`
- `src/metadata.ts`
- `src/index.ts`
- `src/locales/zh.json`
- `src/locales/en.json`

## 第三步：定义属性

`schema.ts` 负责：

- 定义字段类型
- 设置默认值
- 为运行时和属性面板提供契约

## 第四步：生成属性面板

`controls.ts` 负责：

- 分组字段
- 定义控件类型
- 控制哪些字段支持绑定

## 第五步：实现运行时逻辑

`defineWidget` 负责：

- 接收属性
- 创建 DOM 容器
- 实现 `update`
- 实现 `destroy`

## 第六步：在 Studio 中联调

常见流程：

```bash
pnpm build:widgets
pnpm dev
```

这里的 `pnpm dev` 仍然是前端独立运行模式，足够用于大多数 Widget 联调。

如果你还需要单独调试某个组件包，也可以用：

```bash
pnpm vis-cli dev <widget-path-or-id>
pnpm vis-cli validate <widget-path-or-id>
```

## 你最该先读哪几份材料

- [Widget 快速入门](/development/quick-start)
- 仓库文件：`tools/cli/README.md`
- 仓库文件：`packages/thingsvis-widget-sdk/README.md`

## 设计边界

开发 Widget 时建议记住这几条：

- 共享契约进 `@thingsvis/schema`
- 不要把旧版 Widget 入口模式继续当主线
- 让 `schema` 和 `controls` 保持一致
- 优先做清晰、可绑定、可调试的属性面板

## Studio 联调界面

下面这张图可以作为联调时的参考视图：左侧是组件库，右侧是属性面板，中间是画布。

![Studio 中的 Widget 联调界面](/images/development/widget-in-studio.png)

> `vis-cli create` 的终端输出截图仍待补充；如果你希望把 CLI 也做成图文教程，建议后续补一张真实命令执行截图。
