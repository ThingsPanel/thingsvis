/**
 * CanvasSettingsPanel — 画布设置面板
 * 从 Editor.tsx 提取的子组件 (Phase 6)
 * 在右侧面板未选中节点时显示
 */
import { useTranslation } from 'react-i18next';
import { NumericInput } from '@/components/ui/NumericInput';

import { processThumbnailFile } from '../../lib/storage/thumbnail';
import { ColorInput } from '@/components/ui/color-input';
import { ImageSourceInput } from './ImageSourceInput';
import { CANVAS_THEMES, validateCanvasTheme } from '@thingsvis/schema';
import { cn } from '@/lib/utils';

export interface CanvasConfig {
  id: string;
  name: string;
  projectName?: string;
  thumbnail: string;
  mode: 'fixed' | 'infinite' | 'grid';
  width: number;
  height: number;
  theme: string;
  gridCols?: number;
  gridRowHeight?: number;
  gridGap?: number;
  padding?: number;
  background?: {
    color?: string;
    image?: string;
    size?: string;
    repeat?: string;
    attachment?: string;
  };
  scaleMode?: 'fit-min' | 'fit-width' | 'fit-height' | 'stretch' | 'original';
  previewAlignY?: 'top' | 'center';
  [key: string]: any;
}

interface CanvasSettingsPanelProps {
  canvasConfig: Record<string, any>;
  onConfigChange: (config: any) => void;
  onLayoutModeChange: (mode: 'fixed' | 'infinite' | 'grid', hasNodes: boolean) => boolean; // returns shouldProceed
  onClearCanvas: (mode: 'fixed' | 'infinite' | 'grid') => void;
  onMarkDirty: () => void;
  onZoomReset: () => void;
}

export function CanvasSettingsPanel({
  canvasConfig,
  onConfigChange,
  onLayoutModeChange,
  onMarkDirty,
  onZoomReset,
}: CanvasSettingsPanelProps) {
  const { t } = useTranslation('editor');

  // Guard: legacy projects store background as a string — normalize to object
  const bg: Record<string, string> =
    typeof canvasConfig.background === 'object' && canvasConfig.background !== null
      ? (canvasConfig.background as Record<string, string>)
      : {};
  const themeOverrides = (canvasConfig.themeOverrides ?? {}) as Record<string, string>;
  const updateThemeOverride = (key: string, value: string) => {
    const next = { ...themeOverrides };
    if (value.trim()) next[key] = value.trim();
    else delete next[key];
    onConfigChange({
      ...canvasConfig,
      themeOverrides: Object.keys(next).length ? next : undefined,
    });
  };

  return (
    <div className="w-full space-y-4 pb-4">
      <div className="px-2">
        <div className="space-y-2">
          <label className="text-sm font-medium">{t('canvas.pageName')}</label>
          <input
            value={canvasConfig.name}
            onChange={(e) => onConfigChange({ ...canvasConfig, name: e.target.value })}
            className="h-8 w-full rounded-md border border-input bg-background px-3 text-sm focus:ring-1 focus:ring-[#6965db] focus:border-[#6965db]"
          />
        </div>
        <div className="mt-4 space-y-2">
          <label className="text-sm font-medium">{t('canvas.thumbnail')}</label>
          <div className="flex items-center gap-2">
            {canvasConfig.thumbnail ? (
              <div className="relative group w-full">
                <img
                  src={canvasConfig.thumbnail}
                  alt="Thumbnail"
                  className="w-full h-20 object-cover rounded-md border border-border"
                />
                <button
                  onClick={() => {
                    onConfigChange({ ...canvasConfig, thumbnail: '' });
                    onMarkDirty();
                  }}
                  className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/50 text-white opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-xs"
                >
                  ×
                </button>
              </div>
            ) : (
              <label className="flex-1 h-20 border-2 border-dashed border-border rounded-md flex items-center justify-center cursor-pointer hover:border-[#6965db] transition-colors">
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      try {
                        const thumbnail = await processThumbnailFile(file);
                        onConfigChange({ ...canvasConfig, thumbnail });
                        onMarkDirty();
                      } catch (error) {
                        console.error('Failed to process thumbnail', error);
                        alert(t('canvas.thumbnailFailed'));
                      }
                    }
                  }}
                />
                <span className="text-xs text-muted-foreground">{t('canvas.clickToUpload')}</span>
              </label>
            )}
          </div>
        </div>
      </div>

      {/* Canvas Config */}
      <div className="px-2 border-t border-border pt-3">
        <h3 className="text-[12px] font-normal text-muted-foreground uppercase tracking-wider mb-2">
          {t('canvas.settings')}
        </h3>
        <div className="space-y-2 flex flex-col">
          <div className="space-y-2 order-2 mt-3">
            <label className="text-sm font-medium">{t('canvas.theme')}</label>
            <div className="grid grid-cols-2 gap-3">
              {Object.values(CANVAS_THEMES).map((tOpt) => {
                const isSelected = validateCanvasTheme(canvasConfig.theme) === tOpt.id;
                return (
                  <button
                    key={tOpt.id}
                    type="button"
                    onClick={() => onConfigChange({ ...canvasConfig, theme: tOpt.id })}
                    aria-pressed={isSelected}
                    aria-label={t(tOpt.i18nKey as any) || tOpt.fallbackLabel}
                    className={cn(
                      'group relative flex flex-col items-center gap-2 p-3 rounded-md border-2 transition-all text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2',
                      isSelected
                        ? 'border-primary bg-background shadow-sm'
                        : 'border-muted/30 bg-muted/20 hover:border-muted-foreground/30 hover:bg-muted/40',
                    )}
                  >
                    <div
                      className="flex h-12 w-full items-end gap-1 rounded-lg border border-black/10 p-2"
                      style={{ backgroundColor: tOpt.swatch[0] }}
                    >
                      <div
                        className="h-full flex-1 rounded-sm opacity-95"
                        style={{ backgroundColor: tOpt.swatch[1] }}
                      />
                      {[2, 3, 4].map((index, i) => (
                        <div
                          key={index}
                          className="w-2 rounded-t-sm"
                          style={{
                            height: `${[48, 76, 62][i]}%`,
                            backgroundColor: tOpt.swatch[index],
                          }}
                        />
                      ))}
                    </div>
                    <span
                      className={cn(
                        'text-xs font-semibold transition-colors truncate w-full',
                        isSelected ? 'text-primary' : 'text-muted-foreground',
                      )}
                    >
                      {t(tOpt.i18nKey as any) || tOpt.fallbackLabel}
                    </span>
                    {isSelected && (
                      <div className="absolute top-2 right-2 w-2 h-2 rounded-full bg-primary ring-2 ring-white" />
                    )}
                  </button>
                );
              })}
            </div>
            <details className="mt-4 rounded-md border border-border bg-muted/20 p-3">
              <summary className="cursor-pointer text-sm font-medium">
                <span>{t('canvas.themeOverrides')}</span>
                <div className="mt-1 text-[11px] leading-4 text-muted-foreground">
                  {t('canvas.themeOverridesHint')}
                </div>
              </summary>
              <div className="mt-3 space-y-3">
                <label className="flex items-center justify-between text-xs">
                  {t('canvas.density')}
                  <select
                    className="rounded border bg-background px-2 py-1"
                    value={themeOverrides.density ?? ''}
                    onChange={(e) => updateThemeOverride('density', e.target.value)}
                  >
                    <option value="">{t('canvas.densityAuto')}</option>
                    <option value="standard">{t('canvas.densityStandard')}</option>
                    <option value="compact">{t('canvas.densityCompact')}</option>
                    <option value="touch">{t('canvas.densityTouch')}</option>
                  </select>
                </label>
                <div className="grid grid-cols-2 gap-3">
                  {(['cardPadding', 'cardRadius'] as const).map((key) => {
                    const max = key === 'cardPadding' ? 32 : 16;
                    return (
                      <label key={key} className="space-y-1 text-xs text-muted-foreground">
                        {t(key === 'cardPadding' ? 'canvas.cardPadding' : 'canvas.cardRadius')}
                        <input
                          className="w-full rounded border bg-background px-2 py-1"
                          type="number"
                          min={0}
                          max={max}
                          placeholder={t('canvas.densityAuto')}
                          value={themeOverrides[key] ?? ''}
                          onChange={(e) =>
                            updateThemeOverride(
                              key,
                              e.target.value === ''
                                ? ''
                                : String(
                                    Math.min(max, Math.max(0, Math.round(e.target.valueAsNumber))),
                                  ),
                            )
                          }
                        />
                      </label>
                    );
                  })}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {(
                    [
                      ['surface', 'themeSurface'],
                      ['textPrimary', 'themeTextPrimary'],
                      ['textSecondary', 'themeTextSecondary'],
                      ['textMuted', 'themeTextMuted'],
                      ['primary', 'themePrimary'],
                      ['border', 'themeBorder'],
                      ['statusWarning', 'themeStatusWarning'],
                      ['surfaceBorder', 'themeSurfaceBorder'],
                      ['axis', 'themeAxis'],
                      ['statusOnline', 'themeStatusOnline'],
                      ['statusOffline', 'themeStatusOffline'],
                      ['statusMaintenance', 'themeStatusMaintenance'],
                      ['statusCritical', 'themeStatusCritical'],
                      ['statusInfo', 'themeStatusInfo'],
                      ['statusSuccess', 'themeStatusSuccess'],
                      ['series1', 'themeSeries1'],
                      ['series2', 'themeSeries2'],
                      ['series3', 'themeSeries3'],
                      ['series4', 'themeSeries4'],
                      ['series5', 'themeSeries5'],
                      ['series6', 'themeSeries6'],
                    ] as const
                  ).map(([key, labelKey]) => (
                    <div key={key} className="space-y-1">
                      <label className="text-xs text-muted-foreground">
                        {t(`canvas.${labelKey}`)}
                      </label>
                      <ColorInput
                        value={themeOverrides[key] ?? ''}
                        onChange={(value) => updateThemeOverride(key, value)}
                      />
                    </div>
                  ))}
                </div>
                {Object.keys(themeOverrides).length > 0 && (
                  <button
                    type="button"
                    className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
                    onClick={() => onConfigChange({ ...canvasConfig, themeOverrides: undefined })}
                  >
                    {t('canvas.themeReset')}
                  </button>
                )}
              </div>
            </details>
          </div>

          <div className="space-y-2 order-1">
            <label className="text-sm font-medium">{t('canvas.mode')}</label>
            <div className="grid grid-cols-3 gap-1 rounded-lg border border-border bg-muted/40 p-1">
              {[
                ['grid', t('canvas.modeGrid')],
                ['fixed', t('canvas.modeFixed')],
                ['infinite', t('canvas.modeInfinite')],
              ].map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  className={cn(
                    'h-8 rounded-md px-1 text-xs font-medium transition-colors',
                    canvasConfig.mode === mode
                      ? 'bg-background text-[#6965db] shadow-sm ring-1 ring-[#6965db]/30'
                      : 'text-muted-foreground hover:bg-background/70 hover:text-foreground',
                  )}
                  onClick={() => {
                    const newMode = mode as 'fixed' | 'infinite' | 'grid';
                    if (newMode !== canvasConfig.mode) {
                      const shouldProceed = onLayoutModeChange(newMode, true);
                      if (!shouldProceed) {
                        return;
                      }

                      onConfigChange({ ...canvasConfig, mode: newMode });
                      onZoomReset();
                    }
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {canvasConfig.mode === 'grid' ? (
            <div className="space-y-2 order-1 mb-3">
              {/* Canvas size for grid mode */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <label className="text-sm font-medium">{t('canvas.width')}</label>
                  <NumericInput
                    value={canvasConfig.width}
                    onValueChange={(nextValue) =>
                      onConfigChange({ ...canvasConfig, width: nextValue ?? canvasConfig.width })
                    }
                    className="h-8 text-sm rounded-md focus:ring-1 focus:ring-[#6965db] focus:border-[#6965db]"
                    min={800}
                    max={4000}
                    mode="int"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium">{t('canvas.height')}</label>
                  <NumericInput
                    value={canvasConfig.height}
                    onValueChange={(nextValue) =>
                      onConfigChange({ ...canvasConfig, height: nextValue ?? canvasConfig.height })
                    }
                    className="h-8 text-sm rounded-md focus:ring-1 focus:ring-[#6965db] focus:border-[#6965db]"
                    min={600}
                    max={3000}
                    mode="int"
                  />
                </div>
              </div>
              {/* Grid settings */}
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-2">
                  <label className="text-sm font-medium">{t('canvas.gridCols')}</label>
                  <NumericInput
                    value={canvasConfig.gridCols ?? 24}
                    min={1}
                    max={48}
                    onValueChange={(nextValue) =>
                      onConfigChange({
                        ...canvasConfig,
                        gridCols: nextValue ?? canvasConfig.gridCols ?? 24,
                      })
                    }
                    className="h-8 text-sm rounded-md focus:ring-1 focus:ring-[#6965db] focus:border-[#6965db]"
                    mode="int"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium">{t('canvas.gridRowHeight')}</label>
                  <NumericInput
                    value={canvasConfig.gridRowHeight ?? 50}
                    min={5}
                    max={200}
                    onValueChange={(nextValue) =>
                      onConfigChange({
                        ...canvasConfig,
                        gridRowHeight: nextValue ?? canvasConfig.gridRowHeight ?? 50,
                      })
                    }
                    className="h-8 text-sm rounded-md focus:ring-1 focus:ring-[#6965db] focus:border-[#6965db]"
                    mode="int"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium">{t('canvas.gridGap')}</label>
                  <NumericInput
                    value={canvasConfig.gridGap ?? 10}
                    min={0}
                    max={50}
                    onValueChange={(nextValue) =>
                      onConfigChange({
                        ...canvasConfig,
                        gridGap: nextValue ?? canvasConfig.gridGap ?? 10,
                      })
                    }
                    className="h-8 text-sm rounded-md focus:ring-1 focus:ring-[#6965db] focus:border-[#6965db]"
                    mode="int"
                  />
                </div>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">{t('canvas.padding')}</label>
                <NumericInput
                  value={canvasConfig.padding ?? 0}
                  min={0}
                  max={200}
                  onValueChange={(nextValue) =>
                    onConfigChange({
                      ...canvasConfig,
                      padding: nextValue ?? canvasConfig.padding ?? 0,
                    })
                  }
                  className="h-8 text-sm rounded-md focus:ring-1 focus:ring-[#6965db] focus:border-[#6965db]"
                  mode="int"
                />
              </div>
              <p className="text-xs text-muted-foreground">{t('canvas.gridSnapTip')}</p>
            </div>
          ) : canvasConfig.mode === 'fixed' ? (
            <div className="space-y-2 order-1 mb-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <label className="text-sm font-medium">{t('canvas.width')}</label>
                  <NumericInput
                    value={canvasConfig.width}
                    onValueChange={(nextValue) =>
                      onConfigChange({ ...canvasConfig, width: nextValue ?? canvasConfig.width })
                    }
                    className="h-8 text-sm rounded-md focus:ring-1 focus:ring-[#6965db] focus:border-[#6965db]"
                    min={800}
                    max={4000}
                    mode="int"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium">{t('canvas.height')}</label>
                  <NumericInput
                    value={canvasConfig.height}
                    onValueChange={(nextValue) =>
                      onConfigChange({ ...canvasConfig, height: nextValue ?? canvasConfig.height })
                    }
                    className="h-8 text-sm rounded-md focus:ring-1 focus:ring-[#6965db] focus:border-[#6965db]"
                    min={600}
                    max={3000}
                    mode="int"
                  />
                </div>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">{t('canvas.padding')}</label>
                <NumericInput
                  value={canvasConfig.padding ?? 0}
                  min={0}
                  max={200}
                  onValueChange={(nextValue) =>
                    onConfigChange({
                      ...canvasConfig,
                      padding: nextValue ?? canvasConfig.padding ?? 0,
                    })
                  }
                  className="h-8 text-sm rounded-md focus:ring-1 focus:ring-[#6965db] focus:border-[#6965db]"
                  mode="int"
                />
              </div>
            </div>
          ) : null}

          {/* Scale mode setting — only relevant for fixed canvas modes, not grid (which is auto-responsive) */}
          {canvasConfig.mode !== 'infinite' && canvasConfig.mode !== 'grid' && (
            <div className="space-y-2 mt-2">
              <div className="space-y-2">
                <label className="text-sm font-medium">{t('canvas.scaleMode')}</label>
                <select
                  value={canvasConfig.scaleMode || 'fit-min'}
                  onChange={(e) => onConfigChange({ ...canvasConfig, scaleMode: e.target.value })}
                  className="w-full h-8 px-3 text-sm rounded-md border border-input bg-background focus:outline-none focus:ring-1 focus:ring-ring "
                >
                  <option value="fit-min">{t('canvas.scaleModeFitMin')}</option>
                  <option value="fit-width">{t('canvas.scaleModeFitWidth')}</option>
                  <option value="fit-height">{t('canvas.scaleModeFitHeight')}</option>
                  <option value="stretch">{t('canvas.scaleModeStretch')}</option>
                  <option value="original">{t('canvas.scaleModeOriginal')}</option>
                </select>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium">
                  {t('canvas.previewAlignY', { defaultValue: '预览垂直对齐' })}
                </label>
                <select
                  value={canvasConfig.previewAlignY || 'center'}
                  onChange={(e) =>
                    onConfigChange({ ...canvasConfig, previewAlignY: e.target.value })
                  }
                  className="w-full h-8 px-3 text-sm rounded-md border border-input bg-background focus:outline-none focus:ring-1 focus:ring-ring "
                >
                  <option value="center">
                    {t('canvas.previewAlignYCenter', { defaultValue: '居中' })}
                  </option>
                  <option value="top">
                    {t('canvas.previewAlignYTop', { defaultValue: '顶部' })}
                  </option>
                </select>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Global Background Settings */}
      <div className="px-2 border-t border-border pt-4">
        <h3 className="text-[12px] font-normal text-muted-foreground uppercase tracking-wider mb-4">
          {t('canvas.globalBackground')}
        </h3>
        <div className="space-y-4">
          <div className="space-y-3">
            <label className="text-sm font-medium">{t('canvas.backgroundColor')}</label>
            <ColorInput
              value={bg.color || ''}
              onChange={(v) => onConfigChange({ ...canvasConfig, background: { ...bg, color: v } })}
            />
          </div>

          <div className="space-y-3">
            <label className="text-sm font-medium">{t('canvas.backgroundImage')}</label>
            <ImageSourceInput
              value={bg.image || ''}
              onChange={(val) =>
                onConfigChange({
                  ...canvasConfig,
                  background: { ...bg, image: val },
                })
              }
            />
          </div>

          <div className="grid grid-cols-2 gap-3 mt-3">
            <div className="space-y-3">
              <label className="text-sm font-medium">{t('canvas.bgSize')}</label>
              <select
                value={bg.size || 'cover'}
                onChange={(e) =>
                  onConfigChange({
                    ...canvasConfig,
                    background: { ...bg, size: e.target.value },
                  })
                }
                className="w-full h-8 px-3 text-sm rounded-md border border-input bg-background focus:outline-none focus:ring-1 focus:ring-ring "
              >
                <option value="cover">{t('canvas.bgSizeCover')}</option>
                <option value="contain">{t('canvas.bgSizeContain')}</option>
                <option value="100% 100%">{t('canvas.bgSizeStretch')}</option>
                <option value="auto">{t('canvas.bgSizeAuto')}</option>
              </select>
            </div>
            <div className="space-y-3">
              <label className="text-sm font-medium">{t('canvas.bgRepeat')}</label>
              <select
                value={bg.repeat || 'no-repeat'}
                onChange={(e) =>
                  onConfigChange({
                    ...canvasConfig,
                    background: { ...bg, repeat: e.target.value },
                  })
                }
                className="w-full h-8 px-3 text-sm rounded-md border border-input bg-background focus:outline-none focus:ring-1 focus:ring-ring "
              >
                <option value="no-repeat">{t('canvas.bgRepeatNone')}</option>
                <option value="repeat">{t('canvas.bgRepeatTile')}</option>
                <option value="repeat-x">{t('canvas.bgRepeatX')}</option>
                <option value="repeat-y">{t('canvas.bgRepeatY')}</option>
              </select>
            </div>
          </div>

          {canvasConfig.mode === 'grid' && (
            <div className="space-y-3 mt-3">
              <label className="text-sm font-medium">{t('canvas.bgAttachment')}</label>
              <select
                value={bg.attachment || 'scroll'}
                onChange={(e) =>
                  onConfigChange({
                    ...canvasConfig,
                    background: { ...bg, attachment: e.target.value },
                  })
                }
                className="w-full h-8 px-3 text-sm rounded-md border border-input bg-background focus:outline-none focus:ring-1 focus:ring-ring "
              >
                <option value="scroll">{t('canvas.bgAttachmentScroll')}</option>
                <option value="fixed">{t('canvas.bgAttachmentFixed')}</option>
              </select>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
