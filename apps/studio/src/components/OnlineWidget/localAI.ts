import { OnlineWidgetSchema, type OnlineWidget } from '@thingsvis/schema';

type Field = { key: string; label: string; kind: string; unit: string };

export function localPrompt(
  request: string,
  definition: OnlineWidget,
  pristine: boolean,
  fields: Field[],
  image: boolean,
) {
  const { name, width, height, source } = definition;
  const context = pristine
    ? { name, width, height }
    : { name, width, height, fields: definition.fields, source };
  return [
    '请为 ThingsVis ' +
      (pristine ? '创建一个' : '修改当前') +
      '可视化组件。只返回一个完整的合法 JSON 对象，不要解释、补丁或 Markdown。无需访问项目文件。',
    '需求：' + (request.trim() || (pristine ? '【在这里填写组件需求】' : '【在这里填写修改要求】')),
    image && '我会另附参考图，请参考布局与视觉风格。',
    (pristine
      ? '初始名称和尺寸（未命名时请按用途命名）：'
      : '当前组件（保留已有字段 key、类型和设置，除非需求明确要求调整）：') +
      JSON.stringify(context),
    fields.length > 0 &&
      '以下每项都必须按原 key 和 kind 加入 fields，设为 bind:true，并在 render 中展示。单位用于显示：' +
        JSON.stringify(fields),
    '输出格式示例（按需求替换内容）：',
    JSON.stringify({
      name: '温度卡',
      width: 480,
      height: 300,
      fields: [
        { key: 'title', label: '标题', kind: 'string', value: '当前温度', bind: false },
        { key: 'temp', label: '温度', kind: 'number', value: 26, bind: true },
      ],
      source: `function render(p: any, width: number, height: number): string { return '<div>'+p.title+' '+(p.temp == null ? '—' : p.temp+' °C')+'</div>' }`,
    }),
    'name、label 为 1–64 字符，宽高为 48–4096 的整数。fields 最多 48 项，key 唯一、以英文字母开头，仅含字母数字下划线，最多 48 字符。kind 为 number、boolean、string 或 color，value 类型匹配，字符串最多 1024 字符，颜色用 #RRGGBB。测量值 bind:true，提供合理示例值，标题、颜色等设置 bind:false。',
    'source 是不超过 50000 字符的完整 TypeScript 字符串，按 JSON 规则转义换行和引号。使用示例中的同步 render 签名，返回自适应容器的非空 HTML 字符串，可用内联 CSS、style 和 SVG，内置水泵图片为 <img src="asset:pump">。通过 p.key 读取属性，缺失数据用 —，不编造历史数据。禁止 import、export、JSX、DOM、网络请求、外部资源、事件和脚本。',
  ]
    .filter(Boolean)
    .join('\n\n');
}

export function parseLocalWidget(text: string, fields: Field[]) {
  if (text.length > 700000) throw Error('结果过长，请让 AI 精简组件代码。');
  const input = text.trim();
  const fenced = input.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  let raw: unknown;
  try {
    raw = JSON.parse(fenced?.[1] ?? input);
  } catch {
    throw Error('请粘贴完整的组件 JSON，去掉解释文字。只有 render 函数时，请切换到「源码」编辑。');
  }
  const result = OnlineWidgetSchema.safeParse(raw);
  if (!result.success) {
    const key = result.error.issues[0]?.path.join('.');
    throw Error(
      '组件格式有误' + (key ? '，请检查 ' + key : '') + '。请让 AI 按提示词返回完整 JSON。',
    );
  }
  const missing = fields.filter(
    (f) => !result.data.fields.some((v) => v.key === f.key && v.kind === f.kind && v.bind),
  );
  if (missing.length)
    throw Error(
      '请让 AI 保留所选字段的类型并设为可绑定：' +
        missing.map((f) => f.key + '（' + f.label + '）').join('、'),
    );
  return result.data;
}
