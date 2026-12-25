import React from 'react';
import {
  Activity,
  BatteryCharging,
  Bell,
  Box,
  ChartColumn,
  ChartLine,
  ChevronDown,
  Cpu,
  Droplets,
  Fan,
  Gauge,
  Layers,
  Lightbulb,
  Power,
  Server,
  Sun,
  Thermometer,
  Waves,
  Wind,
  Zap,
  MapPin,
  type LucideIcon,
} from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

const options: [string, string, LucideIcon, RegExp?][] = [
  ['battery', '电池', BatteryCharging, /储能|电池|电量|battery|\bsoc\b/i],
  ['temperature', '温度', Thermometer, /温度|温湿|测温|temperature/i],
  ['humidity', '湿度', Droplets, /湿度|水滴|humidity/i],
  ['level', '液位', Waves, /液位|水位|流量|水箱|水罐|flow/i],
  ['fan', '风机', Fan, /风机|电机|水泵|循环泵|motor|pump|fan/i],
  ['wind', '风速', Wind, /风速|风向|wind/i],
  ['solar', '光伏', Sun, /光伏|太阳能|solar/i],
  ['power', '电力', Zap, /功率|电压|电流|用电|电能|voltage|power/i],
  ['gauge', '仪表', Gauge, /仪表|压力|负载|转速|gauge/i],
  ['alarm', '告警', Bell, /告警|报警|预警|alarm/i],
  ['trend', '趋势', ChartLine, /趋势|曲线|折线|trend/i],
  ['chart', '柱状图', ChartColumn, /统计|柱状|柱形|排行|chart/i],
  ['light', '照明', Lightbulb, /照明|灯光|路灯|light/i],
  ['switch', '开关', Power, /开关|启停|switch/i],
  ['server', '服务器', Server, /服务器|机柜|server/i],
  ['chip', '芯片', Cpu, /网关|芯片|cpu/i],
  ['status', '状态', Activity, /状态|监测|监控|status/i],
  ['location', '定位', MapPin, /定位|位置|地图|gps/i],
  ['layers', '组合', Layers, /组合/],
  ['box', '组件', Box],
];

export function widgetIcon(name: string, icon?: string, preset = false) {
  const choice = options.find(([key]) => key === icon);
  return (
    choice?.[2] ??
    options.find(([, , , pattern]) => pattern?.test(name))?.[2] ??
    (preset ? Layers : Box)
  );
}

type Props = {
  name: string;
  icon?: string;
  preset?: boolean;
  disabled?: boolean;
  showLabel?: boolean;
  onChange: (icon?: string) => void;
};

export function WidgetIconPicker({ name, icon, preset, disabled, showLabel, onChange }: Props) {
  const Icon = widgetIcon(name, icon, preset);
  const Auto = widgetIcon(name, undefined, preset);
  const label = options.find(([key]) => key === icon)?.[1] ?? '自动匹配';
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          className={showLabel ? 'ow-binding' : 'ow-icon-trigger'}
          aria-label={showLabel ? `组件图标，${label}` : '选择组件图标'}
          title="选择组件库中显示的图标"
        >
          <Icon />
          {showLabel && <span>{label}</span>}
          <ChevronDown />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align={showLabel ? 'end' : 'start'}
        sideOffset={8}
        aria-label="组件图标"
        className="z-[1550] grid grid-cols-5 gap-1 rounded-lg p-2"
        onKeyDown={(e) => {
          if (e.key === 'Escape') e.stopPropagation();
        }}
      >
        <DropdownMenuItem
          title="自动匹配"
          aria-label="自动匹配"
          className={`col-span-5 mb-1 text-xs ${!icon ? 'bg-primary/10 text-primary' : ''}`}
          onSelect={() => onChange(undefined)}
        >
          <Auto /> 自动匹配
        </DropdownMenuItem>
        {options.map(([key, label, Glyph]) => (
          <DropdownMenuItem
            key={key}
            aria-label={label}
            title={label}
            className={`size-9 justify-center ${icon === key ? 'bg-primary/10 text-primary' : ''}`}
            onSelect={() => onChange(key)}
          >
            <Glyph className="size-5 text-current" />
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
