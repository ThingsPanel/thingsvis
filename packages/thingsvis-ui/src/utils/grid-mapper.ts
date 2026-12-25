import type { GridSettings, GridPosition, BreakpointConfig } from '@thingsvis/schema';
import { DEFAULT_BREAKPOINTS } from '@thingsvis/schema';

/**
 * Pixel rectangle for rendering
 */
export interface PixelRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface GridClientDropInput {
  clientX: number;
  clientY: number;
  canvasRect: { left: number; top: number };
  colWidth: number;
  cols: number;
  rowHeight: number;
  gap: number;
  zoom?: number;
  itemWidth?: number;
}

/**
 * Calculate column width in pixels
 * 
 * @param settings - Grid settings
 * @param containerWidth - Container width in pixels
 * @returns Column width in pixels
 * 
 * Formula: (containerWidth - (cols - 1) * gap) / cols
 */
export function calculateColWidth(
  settings: Pick<GridSettings, 'cols' | 'gap'>,
  containerWidth: number
): number {
  const { cols, gap } = settings;
  return (containerWidth - (cols - 1) * gap) / cols;
}

/**
 * Convert a client point inside the rendered grid canvas to a grid cell.
 */
export function clientPointToGrid(input: GridClientDropInput): { x: number; y: number } {
  const {
    clientX,
    clientY,
    canvasRect,
    colWidth,
    cols,
    rowHeight,
    gap,
    zoom = 1,
    itemWidth = 4,
  } = input;

  const safeZoom = zoom > 0 ? zoom : 1;
  const relX = clientX - canvasRect.left;
  const relY = clientY - canvasRect.top;
  const cellWidth = (colWidth + gap) * safeZoom;
  const cellHeight = (rowHeight + gap) * safeZoom;
  const maxX = Math.max(0, cols - itemWidth);

  return {
    x: Math.max(0, Math.min(maxX, Math.floor(relX / cellWidth))),
    y: Math.max(0, Math.floor(relY / cellHeight)),
  };
}

/**
 * Convert grid position to pixel rect
 * 
 * @param grid - Grid position { x, y, w, h }
 * @param settings - Grid settings
 * @param containerWidth - Current container width in pixels
 * @returns Pixel rect { x, y, width, height }
 * 
 * @example
 * const pixelRect = gridToPixel({ x: 0, y: 0, w: 4, h: 2 }, settings, 1920);
 */
export function gridToPixel(
  grid: Pick<GridPosition, 'x' | 'y' | 'w' | 'h'>,
  settings: Pick<GridSettings, 'cols' | 'rowHeight' | 'gap'>,
  containerWidth: number
): PixelRect {
  const { rowHeight, gap } = settings;
  const colWidth = calculateColWidth(settings, containerWidth);
  
  return {
    x: grid.x * (colWidth + gap),
    y: grid.y * (rowHeight + gap),
    width: grid.w * colWidth + (grid.w - 1) * gap,
    height: grid.h * rowHeight + (grid.h - 1) * gap,
  };
}

/**
 * Convert pixel position to grid position (snap to nearest cell)
 * 
 * @param pixel - Pixel position { x, y, width?, height? }
 * @param settings - Grid settings
 * @param containerWidth - Current container width in pixels
 * @returns Grid position { x, y, w?, h? }
 * 
 * @example
 * const gridPos = pixelToGrid({ x: 100, y: 50 }, settings, 1920);
 */
export function pixelToGrid(
  pixel: { x: number; y: number; width?: number; height?: number },
  settings: Pick<GridSettings, 'cols' | 'rowHeight' | 'gap'>,
  containerWidth: number
): { x: number; y: number; w?: number; h?: number } {
  const { cols, rowHeight, gap } = settings;
  const colWidth = calculateColWidth(settings, containerWidth);
  const cellWidth = colWidth + gap;
  const cellHeight = rowHeight + gap;
  
  // Calculate grid position (round to nearest cell)
  const x = Math.max(0, Math.min(cols - 1, Math.round(pixel.x / cellWidth)));
  const y = Math.max(0, Math.round(pixel.y / cellHeight));
  
  const result: { x: number; y: number; w?: number; h?: number } = { x, y };
  
  // Calculate grid size if pixel dimensions provided
  if (pixel.width !== undefined) {
    result.w = Math.max(1, Math.round((pixel.width + gap) / cellWidth));
  }
  if (pixel.height !== undefined) {
    result.h = Math.max(1, Math.round((pixel.height + gap) / cellHeight));
  }
  
  return result;
}

/**
 * Snap a pixel position to the nearest grid cell boundary
 * 
 * @param pixel - Pixel position { x, y }
 * @param settings - Grid settings
 * @param containerWidth - Container width
 * @returns Snapped pixel position
 * 
 * @example
 * const snapped = snapToGrid({ x: 105, y: 47 }, settings, 1920);
 */
export function snapToGrid(
  pixel: { x: number; y: number },
  settings: Pick<GridSettings, 'cols' | 'rowHeight' | 'gap'>,
  containerWidth: number
): { x: number; y: number } {
  const { rowHeight, gap } = settings;
  const colWidth = calculateColWidth(settings, containerWidth);
  const cellWidth = colWidth + gap;
  const cellHeight = rowHeight + gap;
  
  return {
    x: Math.round(pixel.x / cellWidth) * cellWidth,
    y: Math.round(pixel.y / cellHeight) * cellHeight,
  };
}

/**
 * Get the active breakpoint for current container width
 * 
 * @param breakpoints - Array of breakpoint configs (sorted by minWidth desc)
 * @param containerWidth - Current container width
 * @returns Active breakpoint config or null
 * 
 * @example
 * const breakpoint = getActiveBreakpoint(breakpoints, 800);
 * // Returns { minWidth: 768, cols: 6 } for 800px width
 */
export function getActiveBreakpoint(
  breakpoints: BreakpointConfig[],
  containerWidth: number
): BreakpointConfig | null {
  // Fall back to default breakpoints when none are configured
  const effectiveBreakpoints = (breakpoints && breakpoints.length > 0) ? breakpoints : DEFAULT_BREAKPOINTS;

  // Sort by minWidth descending
  const sorted = [...effectiveBreakpoints].sort((a, b) => b.minWidth - a.minWidth);

  // Find the first (largest) breakpoint where containerWidth >= minWidth
  for (const bp of sorted) {
    if (containerWidth >= bp.minWidth) {
      return bp;
    }
  }

  // If no breakpoint matches, return the smallest one
  return sorted[sorted.length - 1] ?? null;
}

/**
 * Get effective column count based on container width and breakpoints
 * 
 * @param settings - Grid settings with breakpoints
 * @param containerWidth - Current container width
 * @returns Effective number of columns
 */
export function getEffectiveCols(
  settings: Pick<GridSettings, 'cols' | 'responsive' | 'breakpoints'>,
  containerWidth: number
): number {
  if (!settings.responsive) {
    return settings.cols;
  }

  // Always apply breakpoint logic when responsive=true (DEFAULT_BREAKPOINTS used as fallback inside getActiveBreakpoint)
  const activeBreakpoint = getActiveBreakpoint(settings.breakpoints ?? [], containerWidth);
  return activeBreakpoint?.cols ?? settings.cols;
}

type DisplayItem = Pick<GridPosition, 'x' | 'y' | 'w' | 'h'> & { id: string; pinned: boolean };

/** Reserve authored device slots first. Wider auto-projected tiles can use
 * free columns in the same row before wrapping to the next available row. */
export function placeResponsiveItems(items: DisplayItem[], cols: number, automatic: boolean) {
  const ordered = [...items].sort((a, b) =>
    (automatic ? Number(b.pinned) - Number(a.pinned) : 0) || a.y - b.y || a.x - b.x,
  );
  const placed: DisplayItem[] = [];
  for (const item of ordered) {
    let y = item.y;
    const candidates = [item.x];
    if (automatic && !item.pinned && cols > 2) {
      for (let x = 0; x <= cols - item.w; x++) {
        if (x !== item.x) candidates.push(x);
      }
    }
    while (true) {
      const occupied = placed.filter(p => y < p.y + p.h && p.y < y + item.h);
      const x = candidates.find(left => occupied.every(p =>
        left >= p.x + p.w || left + item.w <= p.x,
      ));
      if (x !== undefined) {
        placed.push({ ...item, x, y });
        break;
      }
      y = Math.min(...occupied.map(p => p.y + p.h));
    }
  }
  return Object.fromEntries(placed.map(item => [item.id, item]));
}

// Minimum readable widths for automatic reflow only. Explicit device layouts win.
const readableWidths: Record<string, number> = {
  'basic/card': 200,
  'basic/text': 144,
  'interaction/basic-button': 100,
  'basic/digital-clock': 168,
  'basic/list': 180,
  'basic/table': 320,
  'basic/paged-table': 320,
  'chart/echarts-bar': 220,
  'chart/echarts-line': 260,
  'chart/echarts-gauge': 180,
  'chart/echarts-pie': 200,
  'chart/realtime-history-curve': 320,
  'interaction/basic-input': 160,
  'interaction/basic-select': 160,
  'interaction/basic-switch': 168,
  'interaction/basic-slider': 180,
  'interaction/date-range-picker': 320,
  'interaction/quick-entry-list': 280,
  'interaction/value-card': 180,
  'custom/alert-list': 300,
  'custom/device-status-card': 260,
  'media/camera-control': 290,
};

export function readableGridColumns(type: string, columnWidth: number, gap: number): number {
  const width = readableWidths[type];
  if (!width || columnWidth <= 0) return 1;
  return Math.ceil((width + gap) / (columnWidth + gap));
}

/**
 * Scale an authored grid position into the active responsive column count.
 * Authored coordinates remain untouched; this is only a render-time projection.
 */
export function scaleGridPositionForResponsive(
  raw: Pick<GridPosition, 'x' | 'y' | 'w' | 'h' | 'layouts'>,
  effectiveCols: number,
  maxCols: number,
  minColumns = 1,
): { x: number; y: number; w: number; h: number } {
  if (effectiveCols === maxCols) return raw;
  // Project authored edges without rounding widths independently. For example,
  // four equal tiles need 1.5 display columns each at the six-column breakpoint.
  const layout = effectiveCols <= 2 ? raw.layouts?.mobile : raw.layouts?.tablet;
  if (layout && layout.w > 0 && layout.h > 0 && layout.x >= 0 && layout.y >= 0 &&
      layout.x + layout.w <= maxCols && maxCols > 0) {
    return {
      x: (layout.x * effectiveCols) / maxCols,
      y: layout.y,
      w: (layout.w * effectiveCols) / maxCols,
      h: layout.h,
    };
  }
  if (effectiveCols <= 2) {
    return { x: 0, y: raw.y, w: Math.max(1, effectiveCols), h: raw.h };
  }

  const scaledW = Math.min(effectiveCols, Math.max(1, minColumns, Math.round((raw.w * effectiveCols) / maxCols)));
  const scaledX = Math.min(
    Math.floor((raw.x * effectiveCols) / maxCols),
    effectiveCols - scaledW,
  );
  return { x: Math.max(0, scaledX), y: raw.y, w: scaledW, h: raw.h };
}
