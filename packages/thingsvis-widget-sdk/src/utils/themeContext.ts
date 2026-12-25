/** Choose the more legible foreground for an opaque theme fill. */
export function resolveFillTextColor(fill: string, fallback = '#ffffff'): string {
    const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(fill.trim());
    if (!match) return fallback;
    const value = match[1]!;
    const hex = value.length === 3 ? value.replace(/./g, (c) => c + c) : value;
    const luminance = [0.2126, 0.7152, 0.0722].reduce((sum, weight, index) => {
        const channel = parseInt(hex.slice(index * 2, index * 2 + 2), 16) / 255;
        return sum + weight * (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
    }, 0);
    return luminance > 0.2 ? '#101828' : '#ffffff';
}

/** Resolved color tokens from CSS custom properties */
export type WidgetColors = {
    bg: string;
    /** Elevated component surface, intentionally distinct from the canvas. */
    surface: string;
    surfaceBorder: string;
    surfaceShadow: string;
    fg: string;
    textPrimary: string;
    textSecondary: string;
    textMuted: string;
    axis: string;
    primary: string;
    border: string;
    /** 6-color data series palette for charts (ECharts option.color) */
    series: [string, string, string, string, string, string];
    statusOnline: string;
    statusWarning: string;
    statusOffline: string;
    statusMaintenance: string;
    statusCritical: string;
    statusInfo: string;
    statusSuccess: string;
};

export type ResolveLayeredColorOptions = {
    instance?: string | null;
    component?: string | null;
    theme?: string | null;
    fallback?: string;
    inheritValues?: string[];
};

/** Dawn fallbacks (used when CSS custom properties are not available) */
const DAWN_FALLBACKS = {
    bg: 'transparent',
    surface: '#ffffff',
    surfaceBorder: 'rgba(31, 41, 55, 0.14)',
    surfaceShadow: 'rgba(15, 23, 42, 0.08)',
    fg: '#1a1a2e',
    textPrimary: '#1a1a2e',
    textSecondary: 'rgba(26, 26, 46, 0.72)',
    textMuted: 'rgba(26, 26, 46, 0.55)',
    axis: 'rgba(0, 0, 0, 0.08)',
    primary: '#6965db',
    border: 'rgba(0, 0, 0, 0.06)',
    series: ['#6965db', '#4ea8a6', '#e8945a', '#e05d6f', '#8b5cf6', '#0ea5e9'],
    statusOnline: '#107c10',
    statusWarning: '#d83b01',
    statusOffline: '#64748b',
    statusMaintenance: '#5c2d91',
    statusCritical: '#d83b01',
    statusInfo: '#0f6cbd',
    statusSuccess: '#107c10',
} as const;

const DEFAULT_INHERIT_TOKENS = ['auto', 'theme', 'inherit'];

function normalizeColorCandidate(value: string | null | undefined, inheritValues: Set<string>): string | null {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    if (!trimmed) return null;
    return inheritValues.has(trimmed.toLowerCase()) ? null : trimmed;
}

/**
 * Resolve widget colors with explicit precedence:
 * instance override -> component default -> theme token -> fallback.
 */
export function resolveLayeredColor({
    instance,
    component,
    theme,
    fallback = '',
    inheritValues = [],
}: ResolveLayeredColorOptions): string {
    const normalizedInheritValues = new Set(
        [...DEFAULT_INHERIT_TOKENS, ...inheritValues]
            .map((value) => value.trim().toLowerCase())
            .filter(Boolean),
    );

    return (
        normalizeColorCandidate(instance, normalizedInheritValues)
        ?? normalizeColorCandidate(component, normalizedInheritValues)
        ?? normalizeColorCandidate(theme, normalizedInheritValues)
        ?? fallback
    );
}

/**
 * Extracts CSS custom property values to build a chart color palette.
 * Canvas charts (such as ECharts) typically cannot consume CSS Variables
 * directly — this utility reads computed styles at mount/update time
 * to enable zero-JS theme switching.
 *
 * @param element The widget mount-point DOM container
 */
export function resolveWidgetColors(element: HTMLElement): WidgetColors {
    if (typeof window === 'undefined' || !element) {
        return {
            ...DAWN_FALLBACKS,
            series: [...DAWN_FALLBACKS.series] as WidgetColors['series'],
        };
    }
    const computed = window.getComputedStyle(element);

    const getVar = (name: string, fallback: string) => {
        const val = computed.getPropertyValue(name).trim();
        if (val) {
            // Handle legacy Tailwind-style space-separated HSL values
            const parts = val.split(/\s+/).filter((p) => p !== '/');
            if (parts.length >= 3 && parts[0] && /^[0-9.]/.test(parts[0])) {
                if (parts.length >= 4) {
                    return `hsla(${parts[0]}, ${parts[1]}, ${parts[2]}, ${parts[3]})`;
                }
                return `hsl(${parts[0]}, ${parts[1]}, ${parts[2]})`;
            }
            return val;
        }
        return fallback;
    };

    return {
        bg:      getVar('--w-bg',       DAWN_FALLBACKS.bg),
        surface: getVar('--w-surface',  DAWN_FALLBACKS.surface),
        surfaceBorder: getVar('--w-surface-border', DAWN_FALLBACKS.surfaceBorder),
        surfaceShadow: getVar('--w-surface-shadow', DAWN_FALLBACKS.surfaceShadow),
        fg:      getVar('--w-fg',       DAWN_FALLBACKS.fg),
        textPrimary: getVar('--w-text-primary', DAWN_FALLBACKS.fg),
        textSecondary: getVar('--w-text-secondary', 'rgba(26, 26, 46, 0.72)'),
        textMuted: getVar('--w-text-muted', 'rgba(26, 26, 46, 0.55)'),
        axis:    getVar('--w-axis',     DAWN_FALLBACKS.axis),
        primary: getVar('--w-primary',  DAWN_FALLBACKS.primary),
        border:  getVar('--w-border',   DAWN_FALLBACKS.border),
        series: [
            getVar('--w-series-1', DAWN_FALLBACKS.series[0]),
            getVar('--w-series-2', DAWN_FALLBACKS.series[1]),
            getVar('--w-series-3', DAWN_FALLBACKS.series[2]),
            getVar('--w-series-4', DAWN_FALLBACKS.series[3]),
            getVar('--w-series-5', DAWN_FALLBACKS.series[4]),
            getVar('--w-series-6', DAWN_FALLBACKS.series[5]),
        ],
        statusOnline: getVar('--w-status-online', DAWN_FALLBACKS.statusOnline),
        statusWarning: getVar('--w-status-warning', DAWN_FALLBACKS.statusWarning),
        statusOffline: getVar('--w-status-offline', DAWN_FALLBACKS.statusOffline),
        statusMaintenance: getVar('--w-status-maintenance', DAWN_FALLBACKS.statusMaintenance),
        statusCritical: getVar('--w-status-critical', DAWN_FALLBACKS.statusCritical),
        statusInfo: getVar('--w-status-info', DAWN_FALLBACKS.statusInfo),
        statusSuccess: getVar('--w-status-success', DAWN_FALLBACKS.statusSuccess),
    };
}
