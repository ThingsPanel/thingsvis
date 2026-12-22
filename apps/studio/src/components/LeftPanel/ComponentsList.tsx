import React, { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import {
  Box,
  BarChart3,
  Film,
  Folder,
  Globe,
  Map,
  Type,
  Repeat,
  Activity,
  Clock,
  Table2,
  ToggleLeft,
  SlidersHorizontal,
  ImageIcon,
  Video,
  Cctv,
  Play,
  Sparkles,
  Frame,
  Circle,
  Wind,
  LucideIcon,
  Search,
  Minus,
  CreditCard,
  ToggleRight,
  AppWindow,
  PieChart,
  Gauge,
  TrendingUp,
  LineChart,
  Hash,
  Square,
  MousePointerClick,
  Calendar,
  TextCursorInput,
  GaugeCircle,
  SquareMenu,
  Bell,
  Cpu,
  Cog,
  Shapes,
  FileText,
  List,
  LayoutGrid,
  Tag,
  TextCursor,
  ChevronDown,
  Maximize2,
  ScanLine,
  Cuboid,
  Triangle,
  TriangleAlert,
} from 'lucide-react';
import {
  Accordion,
  AccordionItem,
  AccordionTrigger,
  AccordionContent,
} from '@/components/ui/accordion';
import { useWidgetLibrary, WidgetLibrary } from '../OnlineWidget/Library';
import { Input } from '@/components/ui/input';
import {
  ensureRegistryLoaded,
  getRegistrySnapshot,
  subscribeRegistry,
} from '@/lib/registry/registry-store';
import type { RegistryListEntry } from '@/lib/registry/registryClient';
import { useTranslation } from 'react-i18next';

export const ICON_MAP: Record<string, LucideIcon> = {
  Box,
  BarChart3,
  Film,
  Folder,
  Globe,
  Map,
  Type,
  Repeat,
  Activity,
  Clock,
  Table2,
  ToggleLeft,
  ToggleRight,
  SlidersHorizontal,
  ImageIcon,
  Image: ImageIcon,
  Video,
  Cctv,
  Play,
  Sparkles,
  Frame,
  Circle,
  Wind,
  Minus,
  CreditCard,
  AppWindow,
  PieChart,
  Gauge,
  TrendingUp,
  LineChart,
  Hash,
  Square,
  MousePointerClick,
  Calendar,
  TextCursorInput,
  GaugeCircle,
  SquareMenu,
  Bell,
  Cpu,
  Cog,
  Shapes,
  FileText,
  List,
  LayoutGrid,
  Tag,
  TextCursor,
  ChevronDown,
  Maximize2,
  ScanLine,
  Cuboid,
  Triangle,
  TriangleAlert,
};

export const COMPONENT_CATEGORY_DEFS = [
  { key: 'layout', Icon: Box },
  { key: 'dataDisplay', Icon: Activity },
  { key: 'charts', Icon: BarChart3 },
  { key: 'resources', Icon: Shapes },
  { key: 'controls', Icon: MousePointerClick },
  { key: 'industrial', Icon: Cpu },
] as const;

export const COMPONENT_ORDER = [
  'basic/rectangle',
  'basic/circle',
  'basic/straight-line',
  'basic/triangle',
  'basic/card',
  'basic/badge',
  'basic/text',
  'basic/rich-text',
  'basic/list',
  'basic/table',
  'basic/paged-table',
  'basic/placeholder',
  'basic/glass-panel',
  'interaction/value-card',
  'basic/digital-clock',
  'custom/device-status-card',
  'interaction/basic-progress',
  'custom/alarm-triangle',
  'custom/alert-list',
  'chart/echarts-bar',
  'chart/echarts-line',
  'chart/echarts-pie',
  'chart/realtime-history-curve',
  'chart/echarts-gauge',
  'media/image',
  'media/video-player',
  'media/iframe',
  'resources/model-3d',
  'media/ezuikit-player',
  'decoration/border-corner',
  'decoration/border-scanline',
  'decoration/tech-border',
  'decoration/section-divider',
  'interaction/basic-button',
  'interaction/basic-input',
  'interaction/basic-select',
  'interaction/date-range-picker',
  'interaction/basic-slider',
  'interaction/basic-switch',
  'interaction/toggle-button',
  'custom/guidance-steps',
  'geo/map',
  'industrial/flow-meter',
  'industrial/pressure-gauge',
  'industrial/tank',
  'industrial/pipe',
  'industrial/valve',
  'industrial/pump',
  'industrial/motor',
  'industrial/svg-symbol',
  'media/camera-control',
] as const;

const componentOrderIndex = new globalThis.Map<string, number>(
  COMPONENT_ORDER.map((componentId, index) => [componentId, index]),
);

type CategoryMap = Record<string, RegistryListEntry[]>;
const HIDDEN_COMPONENT_IDS = new Set([
  'basic/analog-clock',
  'basic/container',
  'basic/line',
  'basic/luxury-clock',
  'basic/rich-text',
  'geo/map-china',
  'decoration/title-decoration',
]);

export type ComponentCategoryKey = (typeof COMPONENT_CATEGORY_DEFS)[number]['key'];
const renderedCategoryKeys = new Set<string>(COMPONENT_CATEGORY_DEFS.map((def) => def.key));

export function resolveComponentCategory(
  entry: Pick<RegistryListEntry, 'category' | 'componentId' | 'displayCategory'>,
): ComponentCategoryKey {
  const explicitCategoryById: Partial<
    Record<(typeof COMPONENT_ORDER)[number], ComponentCategoryKey>
  > = {
    'interaction/value-card': 'dataDisplay',
    'basic/digital-clock': 'dataDisplay',
    'custom/device-status-card': 'dataDisplay',
    'interaction/basic-progress': 'dataDisplay',
    'custom/alarm-triangle': 'dataDisplay',
    'custom/alert-list': 'dataDisplay',
    'media/image': 'resources',
    'media/video-player': 'resources',
    'media/iframe': 'resources',
    'resources/model-3d': 'resources',
    'media/ezuikit-player': 'resources',
    'decoration/border-corner': 'resources',
    'decoration/border-scanline': 'resources',
    'decoration/tech-border': 'resources',
    'decoration/section-divider': 'resources',
    'custom/guidance-steps': 'controls',
    'geo/map': 'industrial',
    'media/camera-control': 'industrial',
  };
  const explicitCategory =
    explicitCategoryById[entry.componentId as (typeof COMPONENT_ORDER)[number]];
  if (explicitCategory) {
    return explicitCategory;
  }

  if (componentOrderIndex.has(entry.componentId)) {
    if (entry.componentId.startsWith('chart/')) return 'charts';
    if (entry.componentId.startsWith('interaction/')) return 'controls';
    if (entry.componentId.startsWith('industrial/')) return 'industrial';
    return 'layout';
  }

  if (entry.displayCategory && renderedCategoryKeys.has(entry.displayCategory)) {
    return entry.displayCategory as ComponentCategoryKey;
  }

  const rawCategory =
    entry.category?.toLowerCase() || (entry.componentId.split('/')[0] || 'basic').toLowerCase();
  const prefixMap: Record<string, ComponentCategoryKey> = {
    basic: 'layout',
    controls: 'controls',
    interaction: 'controls',
    chart: 'charts',
    charts: 'charts',
    media: 'resources',
    resources: 'resources',
    geo: 'industrial',
    custom: 'layout',
    decoration: 'resources',
    industrial: 'industrial',
  };

  return prefixMap[rawCategory] ?? 'layout';
}

export function sortComponentsByConfiguredOrder(entries: RegistryListEntry[]): RegistryListEntry[] {
  return [...entries].sort((left, right) => {
    const leftIndex = componentOrderIndex.get(left.componentId) ?? Number.MAX_SAFE_INTEGER;
    const rightIndex = componentOrderIndex.get(right.componentId) ?? Number.MAX_SAFE_INTEGER;
    return leftIndex - rightIndex;
  });
}

function resolveEntryDisplayName(entry: RegistryListEntry, language: string): string {
  const normalized = (language || '').toLowerCase();
  const baseLanguage = normalized.split('-')[0] ?? normalized;
  const i18nName =
    entry.i18n?.[normalized] ?? entry.i18n?.[baseLanguage] ?? entry.i18n?.zh ?? entry.i18n?.en;

  return i18nName ?? entry.displayName ?? entry.componentId ?? entry.remoteName;
}

export default function ComponentsList({
  onInsert: _onInsert,
  selection,
  insert,
}: {
  onInsert: (type: string) => void;
  selection: import('@thingsvis/schema').NodeSchemaType[];
  insert: (nodes: import('@thingsvis/schema').NodeSchemaType[]) => void;
}) {
  const { t, i18n } = useTranslation('editor');
  const registrySnapshot = useSyncExternalStore(
    subscribeRegistry,
    getRegistrySnapshot,
    getRegistrySnapshot,
  );
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const library = useWidgetLibrary(selection, insert);

  useEffect(() => {
    ensureRegistryLoaded().catch((loadError) => {
      setError(loadError instanceof Error ? loadError.message : String(loadError));
    });
  }, []);

  const entries = (registrySnapshot?.entries ?? []).filter(
    (entry) => !HIDDEN_COMPONENT_IDS.has(entry.componentId),
  );
  const isLoading = registrySnapshot == null && error == null;

  function handleDragStart(e: React.DragEvent, entry: RegistryListEntry) {
    const payload = JSON.stringify({
      type: entry.componentId,
      remoteName: entry.remoteName,
      remoteEntryUrl: entry.remoteEntryUrl,
      localEntryUrl: entry.localEntryUrl,
      staticEntryUrl: entry.staticEntryUrl,
      exposedModule: entry.exposedModule,
    });

    e.dataTransfer.setData('application/thingsvis-widget', payload);
    e.dataTransfer.effectAllowed = 'copy';
  }

  const entriesByCategory = useMemo(() => {
    const map: CategoryMap = {};
    COMPONENT_CATEGORY_DEFS.forEach((def) => {
      map[def.key] = [];
    });

    entries.forEach((entry) => {
      // 优先从注册表读取直接定义好的 category，如果不存在再 fallback 到路径前缀解析
      const category = resolveComponentCategory(entry);
      (map[category] ??= []).push(entry);
    });

    Object.keys(map).forEach((category) => {
      map[category] = sortComponentsByConfiguredOrder(map[category] ?? []);
    });

    return map;
  }, [entries]);

  const filteredCategoriesMap = useMemo(() => {
    if (!searchQuery.trim()) {
      return entriesByCategory;
    }

    const query = searchQuery.toLowerCase();
    const filtered: CategoryMap = {};

    Object.entries(entriesByCategory).forEach(([category, items]) => {
      const matchedItems = items.filter((entry) => {
        const displayName = resolveEntryDisplayName(
          entry,
          i18n.resolvedLanguage ?? i18n.language,
        ).toLowerCase();
        return displayName.includes(query) || entry.componentId.toLowerCase().includes(query);
      });

      if (matchedItems.length > 0) {
        filtered[category] = matchedItems;
      }
    });

    return filtered;
  }, [entriesByCategory, i18n.language, i18n.resolvedLanguage, searchQuery]);

  if (isLoading) {
    return <div className="p-2 text-sm text-muted-foreground">Loading...</div>;
  }

  if (error) {
    return <div className="p-2 text-sm text-red-500">Failed to load registry</div>;
  }

  const hasResults = Object.keys(filteredCategoriesMap).length > 0;

  return (
    <div className="flex flex-col h-full" data-testid="components-list">
      <div className="p-2 pb-3 border-b border-border">
        <div className="flex items-center gap-1.5">
          <div className="relative flex-1">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              type="text"
              placeholder={t('components.searchPlaceholder')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 h-8 text-sm"
              data-testid="components-search"
            />
          </div>
          {library.button}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2">
        <WidgetLibrary library={library} search={searchQuery} />
        {!hasResults && searchQuery && !library.matches(searchQuery).length ? (
          <div className="p-4 text-center text-sm text-muted-foreground">
            {t('components.noResults')}
          </div>
        ) : (
          <Accordion
            key={searchQuery ? 'search-results' : 'category-list'}
            type="multiple"
            defaultValue={searchQuery ? Object.keys(filteredCategoriesMap) : ['layout']}
            className="space-y-2"
          >
            {COMPONENT_CATEGORY_DEFS.map((categoryDef) => {
              const items = filteredCategoriesMap[categoryDef.key] ?? [];
              if (items.length === 0 && searchQuery) {
                return null;
              }

              return (
                <AccordionItem key={categoryDef.key} value={categoryDef.key} className="border-0">
                  <AccordionTrigger className="px-2 py-1.5 hover:bg-accent rounded-md text-sm font-semibold hover:no-underline text-left">
                    <span className="block w-full">
                      {t(`components.categories.${categoryDef.key}`)}
                    </span>
                  </AccordionTrigger>
                  <AccordionContent className="pt-2 pb-1 px-2">
                    {items.length === 0 ? (
                      <div className="text-sm text-muted-foreground px-2 py-1.5">
                        {t('components.noComponents')}
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <div className="grid grid-cols-3 gap-2">
                          {items.map((entry) => {
                            const iconName = entry.icon ?? '';
                            const IconComponent = (iconName && ICON_MAP[iconName]) || Box;
                            const displayName = resolveEntryDisplayName(
                              entry,
                              i18n.resolvedLanguage ?? i18n.language,
                            );

                            return (
                              <button
                                key={entry.componentId}
                                type="button"
                                draggable
                                onDragStart={(e) => handleDragStart(e, entry)}
                                className="h-16 rounded border border-border hover:border-[#6965db] hover:bg-accent flex flex-col items-center justify-center gap-1 transition-colors p-1.5"
                                data-testid="component-card"
                                data-component-id={entry.componentId}
                                title={displayName}
                              >
                                <div className="h-5 w-5 text-foreground mb-0.5">
                                  {entry.iconUrl ? (
                                    <img
                                      src={entry.iconUrl}
                                      alt={displayName}
                                      className="w-6 h-6 object-contain"
                                    />
                                  ) : (
                                    <IconComponent className="h-5 w-5 text-foreground" />
                                  )}
                                </div>
                                <div className="leading-tight text-center">
                                  <div className="text-[11px] text-foreground font-medium truncate w-full px-0.5">
                                    {displayName}
                                  </div>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </AccordionContent>
                </AccordionItem>
              );
            })}
          </Accordion>
        )}
      </div>
    </div>
  );
}
