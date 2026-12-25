import { describe, expect, it } from 'vitest';
import type { BreakpointConfig, GridSettings } from '@thingsvis/schema';
import {
  calculateColWidth,
  getActiveBreakpoint,
  getEffectiveCols,
  gridToPixel,
  pixelToGrid,
  placeResponsiveItems,
  readableGridColumns,
  scaleGridPositionForResponsive,
  snapToGrid,
} from '../src/utils/grid-mapper';

const CONTAINER_WIDTH = 1200;
const GRID_SETTINGS: Pick<GridSettings, 'cols' | 'rowHeight' | 'gap'> = {
  cols: 12,
  rowHeight: 40,
  gap: 8,
};

describe('grid-mapper utilities', () => {
  it('calculates the column width from container width and gaps', () => {
    const colWidth = calculateColWidth(GRID_SETTINGS, CONTAINER_WIDTH);

    expect(colWidth).toBeCloseTo((CONTAINER_WIDTH - (GRID_SETTINGS.cols - 1) * GRID_SETTINGS.gap) / GRID_SETTINGS.cols);
  });

  it('round-trips a grid rectangle through pixel coordinates', () => {
    const gridRect = { x: 2, y: 3, w: 4, h: 2 };

    const pixelRect = gridToPixel(gridRect, GRID_SETTINGS, CONTAINER_WIDTH);
    const mappedBack = pixelToGrid(pixelRect, GRID_SETTINGS, CONTAINER_WIDTH);

    expect(mappedBack).toEqual(gridRect);
  });

  it('clamps negative positions and minimum dimensions when mapping pixels to grid cells', () => {
    const mapped = pixelToGrid(
      { x: -50, y: -1, width: 1, height: 1 },
      GRID_SETTINGS,
      CONTAINER_WIDTH,
    );

    expect(mapped).toEqual({ x: 0, y: 0, w: 1, h: 1 });
  });

  it('snaps pixel coordinates to the nearest grid cell boundary', () => {
    const snapped = snapToGrid({ x: 241, y: 95 }, GRID_SETTINGS, CONTAINER_WIDTH);

    expect(snapped.x).toBeCloseTo(201.33333333333334);
    expect(snapped.y).toBe(96);
  });

  it('selects the largest matching breakpoint after sorting custom breakpoints', () => {
    const breakpoints: BreakpointConfig[] = [
      { minWidth: 0, cols: 4, rowHeight: 24 },
      { minWidth: 900, cols: 12, rowHeight: 36 },
      { minWidth: 600, cols: 8, rowHeight: 30 },
    ];

    expect(getActiveBreakpoint(breakpoints, 950)).toEqual(breakpoints[1]);
    expect(getActiveBreakpoint(breakpoints, 650)).toEqual(breakpoints[2]);
    expect(getActiveBreakpoint(breakpoints, 320)).toEqual(breakpoints[0]);
  });

  it('falls back to base columns when responsive mode is disabled', () => {
    const cols = getEffectiveCols(
      {
        cols: 24,
        responsive: false,
        breakpoints: [{ minWidth: 0, cols: 6, rowHeight: 20 }],
      },
      320,
    );

    expect(cols).toBe(24);
  });

  it('uses breakpoint columns when responsive mode is enabled', () => {
    const cols = getEffectiveCols(
      {
        cols: 24,
        responsive: true,
        breakpoints: [
          { minWidth: 0, cols: 6, rowHeight: 20 },
          { minWidth: 960, cols: 12, rowHeight: 28 },
        ],
      },
      960,
    );

    expect(cols).toBe(12);
  });

  it('gives charts room on tablets and keeps explicit slots and authored data intact', () => {
    const raw = { x: 19, y: 3, w: 5, h: 3 };
    const cols = readableGridColumns('chart/echarts-pie', 115, 16);
    expect(cols).toBe(2);
    expect(readableGridColumns('basic/rectangle', 115, 16)).toBe(1);
    expect(scaleGridPositionForResponsive(raw, 6, 24, cols)).toEqual({ x: 4, y: 3, w: 2, h: 3 });
    const tablet = { ...raw, x: 20, w: 4 };
    expect(scaleGridPositionForResponsive({ ...raw, layouts: { tablet } }, 6, 24, cols))
      .toEqual({ x: 5, y: 3, w: 1, h: 3 });
    expect(scaleGridPositionForResponsive(raw, 24, 24, cols)).toBe(raw);
    expect(raw.w).toBe(5);
  });

  it('reserves hand-placed items, reuses empty columns and only then wraps', () => {
    const item = { x: 0, y: 0, w: 2, h: 3, pinned: false };
    const items = [
      { ...item, id: 'a' },
      { ...item, id: 'b', x: 1 },
      { ...item, id: 'c', x: 2 },
      { ...item, id: 'p', pinned: true },
    ];
    const result = placeResponsiveItems(items, 6, true);
    expect(result.p).toMatchObject({ x: 0, y: 0 });
    expect(result.a).toMatchObject({ x: 2, y: 0 });
    expect(result.b).toMatchObject({ x: 4, y: 0 });
    expect(result.c).toMatchObject({ x: 2, y: 3 });
    expect(placeResponsiveItems(items, 6, false).a).toMatchObject({ x: 0, y: 0 });
  });

  it('projects alternate layouts without rounding adjacent cards into each other', () => {
    const tablet = { x: 6, y: 0, w: 6, h: 4 };
    const mobile = { x: 12, y: 0, w: 12, h: 3 };
    const raw = { ...tablet, layouts: { tablet, mobile } };
    expect(scaleGridPositionForResponsive(raw, 24, 24)).toBe(raw);
    expect(scaleGridPositionForResponsive(raw, 6, 24)).toEqual({ x: 1.5, y: 0, w: 1.5, h: 4 });
    expect(scaleGridPositionForResponsive(raw, 1, 24)).toEqual({ x: 0.5, y: 0, w: 0.5, h: 3 });
    expect(scaleGridPositionForResponsive(raw, 2, 24)).toEqual({ x: 1, y: 0, w: 1, h: 3 });
  });

  it('keeps desktop positions and stacks items at the narrow mobile breakpoint', () => {
    const authored = { x: 6, y: 2, w: 6, h: 2 };

    expect(scaleGridPositionForResponsive(authored, 24, 24)).toEqual(authored);
    expect(scaleGridPositionForResponsive(authored, 2, 24)).toEqual({
      x: 0,
      y: 2,
      w: 2,
      h: 2,
    });
  });
});
