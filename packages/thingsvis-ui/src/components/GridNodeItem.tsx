import React, { useEffect, useRef, useCallback, useSyncExternalStore } from 'react';
import type { KernelStore, KernelState, NodeState } from '@thingsvis/kernel';
import type { WidgetMainModule, WidgetOverlayContext } from '@thingsvis/schema';
import type { PixelRect } from '../utils/grid-mapper';

/** Inline type — mirrors PluginOverlayInstance from @thingsvis/schema/widget-module */
interface PluginOverlayInstance {
    element: HTMLElement;
    update?: (ctx: WidgetOverlayContext) => void;
    destroy?: () => void;
}
import { PropertyResolver } from '../engine/PropertyResolver';
import { buildEmit, type ActionRuntime } from '../engine/executeActions';
import { WidgetErrorBoundary } from './WidgetErrorBoundary';
import { createWidgetThemeColorOverrideStyle } from '../utils/widgetThemeColorOverrides';
import { widgetDensity, AUTO_CARD_STYLE, isAutoCardStyle, isCardModeEnabled, withColorOpacity } from '../utils/cardStyle';
import { WidgetCardHeader } from './WidgetCardHeader';
import type { IBaseStyle } from '@thingsvis/schema';

/** Known shape of node baseStyle coming from schema */
type NodeBaseStyle = Partial<IBaseStyle>;

// ─── Resize handle direction type ───────────────────────────────────────────

export type ResizeHandle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

/** All 8 resize handle descriptors */
const RESIZE_HANDLES: Array<{
    dir: ResizeHandle;
    style: React.CSSProperties;
}> = [
        { dir: 'n', style: { top: -4, left: '50%', transform: 'translateX(-50%)', cursor: 'n-resize' } },
        { dir: 's', style: { bottom: -4, left: '50%', transform: 'translateX(-50%)', cursor: 's-resize' } },
        { dir: 'e', style: { right: -4, top: '50%', transform: 'translateY(-50%)', cursor: 'e-resize' } },
        { dir: 'w', style: { left: -4, top: '50%', transform: 'translateY(-50%)', cursor: 'w-resize' } },
        { dir: 'ne', style: { top: -4, right: -4, cursor: 'ne-resize' } },
        { dir: 'nw', style: { top: -4, left: -4, cursor: 'nw-resize' } },
        { dir: 'se', style: { bottom: -4, right: -4, cursor: 'se-resize' } },
        { dir: 'sw', style: { bottom: -4, left: -4, cursor: 'sw-resize' } },
    ];

const HANDLE_BASE_STYLE: React.CSSProperties = {
    position: 'absolute',
    width: 8,
    height: 8,
    background: '#0078d4',
    border: '1px solid #fff',
    borderRadius: 2,
    zIndex: 200,
};

// ─── Props ───────────────────────────────────────────────────────────────────

export interface GridNodeItemProps {
    nodeId: string;
    /** Stable layer index (bottom=0) used for actual stacking order */
    layerIndex: number;
    /** Pixel rect derived from gridToPixel() for this node */
    pixelRect: PixelRect;
    store: KernelStore;
    resolveWidget?: (type: string) => Promise<WidgetMainModule>;
    onRenderState?: (nodeId: string, status: 'loading' | 'ready' | 'error') => void;
    interactive: boolean;
    isSelected: boolean;
    theme?: string;
    density?: string;
    themeKey?: string;
    /** Widget runtime mode forwarded to DOM overlays */
    widgetMode?: WidgetOverlayContext['mode'];
    /** Explicit locale forwarded into the overlay context */
    locale?: string;
    /** Drag callbacks fed from useGridLayout */
    onDragStart: (nodeId: string, pixelPos: { x: number; y: number }) => void;
    onDragMove: (pixelPos: { x: number; y: number }) => void;
    onDragEnd: () => void;
    /** Resize callbacks fed from useGridLayout */
    onResizeStart: (nodeId: string, handle: ResizeHandle) => void;
    onResizeMove: (delta: { dx: number; dy: number }) => void;
    onResizeEnd: () => void;
    /** Select callback */
    onSelect: (nodeId: string) => void;
    /** Preview position override if pushed away by collision/compaction */
    previewPixelRect?: PixelRect | null;
    /** Current canvas zoom level to scale mouse deltas */
    zoom?: number;
    actionRuntime?: ActionRuntime;
}

// ─── Module cache (stable across re-renders) ─────────────────────────────────

const widgetModuleCache = new Map<string, WidgetMainModule>();

interface NodeRuntimeDependencies {
    dataSourceIds: string[];
    usesVariables: boolean;
}

interface NodeRuntimeSnapshot {
    nodeState: NodeState | undefined;
    dataSourceStates: unknown[];
    variableValues: unknown;
}

const nodeDependencyCache = new WeakMap<object, NodeRuntimeDependencies>();

function getNodeRuntimeDependencies(node: NodeState | undefined): NodeRuntimeDependencies {
    const schemaRef = node?.schemaRef as Record<string, unknown> | undefined;
    if (!schemaRef) return { dataSourceIds: [], usesVariables: false };
    const cached = nodeDependencyCache.get(schemaRef);
    if (cached) return cached;

    const expressions = `${JSON.stringify(schemaRef.props ?? {})}${JSON.stringify(schemaRef.data ?? [])}`;
    const dataSourceIds = Array.from(
        new Set(Array.from(expressions.matchAll(/ds\.([a-zA-Z0-9_-]+)/g), (match) => match[1]!)),
    );
    const dependencies = { dataSourceIds, usesVariables: expressions.includes('var.') };
    nodeDependencyCache.set(schemaRef, dependencies);
    return dependencies;
}

function isSameRuntimeSnapshot(
    previous: NodeRuntimeSnapshot | undefined,
    next: NodeRuntimeSnapshot,
): boolean {
    return Boolean(
        previous &&
        previous.nodeState === next.nodeState &&
        previous.variableValues === next.variableValues &&
        previous.dataSourceStates.length === next.dataSourceStates.length &&
        previous.dataSourceStates.every((value, index) => value === next.dataSourceStates[index]),
    );
}

// ─── Context builder ─────────────────────────────────────────────────────────

function buildOverlayContext(
    node: NodeState,
    store: KernelStore,
    pixelRect: PixelRect,
    theme: string | undefined,
    mode: WidgetOverlayContext['mode'] = 'view',
    locale: string | undefined,
    actionRuntime?: ActionRuntime,
): WidgetOverlayContext {
    const state = store.getState() as KernelState & Record<string, unknown>;
    const resolvedProps = PropertyResolver.resolve(
        node,
        state.dataSources as Record<string, unknown>,
        (state as Record<string, unknown>).variableValues as Record<string, unknown> | undefined,
        locale
    );

    return {
        position: { x: pixelRect.x, y: pixelRect.y },
        size: { width: pixelRect.width, height: pixelRect.height },
        props: resolvedProps,
        variables: ((state as Record<string, unknown>).variableValues ?? {}) as Record<string, unknown>,
        baseStyle: node.schemaRef.baseStyle,
        theme,
        mode,
        locale: locale ?? 'en',
        visible: true,
        emit: buildEmit(
            () => (store.getState() as KernelState).nodesById[node.id]?.schemaRef,
            () => store.getState(),
            undefined,
            actionRuntime,
        ),
        on: (_event: string, _handler: (payload?: unknown) => void) => () => undefined,
    };
}

function hasClickActions(node: NodeState | undefined): boolean {
    const handlers = (node?.schemaRef as Record<string, unknown> | undefined)?.events;
    if (!Array.isArray(handlers)) return false;
    return handlers.some((handler) => {
        const event = (handler as { event?: unknown }).event;
        const actions = (handler as { actions?: unknown[] }).actions;
        return event === 'click' && Array.isArray(actions) && actions.length > 0;
    });
}

function isBasicNode(node: NodeState | undefined): boolean {
    const type = String((node?.schemaRef as Record<string, unknown> | undefined)?.type ?? '');
    return type.startsWith('basic/');
}

function isBasicTextNode(node: NodeState | undefined): boolean {
    const type = String((node?.schemaRef as Record<string, unknown> | undefined)?.type ?? '');
    return type === 'basic/text';
}

// ─── Component ───────────────────────────────────────────────────────────────

/**
 * GridNodeItem
 *
 * Renders a single widget cell in grid mode.
 * Manages the createOverlay lifecycle and exposes drag/resize event handlers.
 * Positioned absolutely using pixelRect (computed from grid coordinates).
 */
export const GridNodeItem: React.FC<GridNodeItemProps> = ({
    nodeId,
    layerIndex,
    pixelRect,
    store,
    resolveWidget,
    onRenderState,
    interactive,
    isSelected,
    theme,
    density,
    themeKey,
    widgetMode = 'view',
    locale,
    onDragStart,
    onDragMove,
    onDragEnd,
    onResizeStart,
    onResizeMove,
    onResizeEnd,
    onSelect,
    previewPixelRect,
    zoom = 1,
    actionRuntime,
}) => {
    const contentRef = useRef<HTMLDivElement>(null);
    const overlayRef = useRef<Partial<PluginOverlayInstance>>({});

    // Reactive baseStyle — re-reads from store so background/border/etc. update without remount
    // Local state for smooth ultra-fast visual dragging & resizing
    const [dragDelta, setDragDelta] = React.useState<{ dx: number; dy: number } | null>(null);
    const [resizeDelta, setResizeDelta] = React.useState<{ dx: number; dy: number; handle: ResizeHandle } | null>(null);

    // Keep a stable ref to the latest pixelRect to avoid stale closures in update effect
    const pixelRectRef = useRef(pixelRect);
    pixelRectRef.current = pixelRect;

    // ── Widget mount / unmount ────────────────────────────────────────────────

    useEffect(() => {
        if (!resolveWidget || !contentRef.current) return;

        const nodeState = (store.getState() as KernelState).nodesById[nodeId];
        if (!nodeState) return;
        const schema = nodeState.schemaRef as Record<string, unknown>;
        const widgetType = schema.type as string;

        let cancelled = false;
        onRenderState?.(nodeId, 'loading');

        const loadAndMount = async () => {
            let module = widgetModuleCache.get(widgetType);
            if (!module) {
                module = await resolveWidget(widgetType);
                widgetModuleCache.set(widgetType, module);
            }
            if (cancelled || !contentRef.current) return;

            contentRef.current.innerHTML = '';

            if (module.createOverlay) {
                const freshNode = (store.getState() as KernelState).nodesById[nodeId];
                if (!freshNode) return;
                const ctx = buildOverlayContext(
                    freshNode,
                    store,
                    pixelRectRef.current,
                    theme,
                    widgetMode,
                    locale,
                    actionRuntime,
                );
                const instance = module.createOverlay(ctx);
                if (cancelled || !contentRef.current) {
                    instance.destroy?.();
                    return;
                }
                instance.element.style.width = '100%';
                instance.element.style.height = '100%';
                if (widgetType === 'basic/circle' || widgetType === 'basic/triangle') {
                    instance.element.style.maxWidth = '100cqmin';
                    instance.element.style.maxHeight = '100cqmin';
                }
                contentRef.current.appendChild(instance.element);
                overlayRef.current = instance;
                // Element is now in the DOM — trigger a post-mount update so that
                // resolveWidgetColors() can walk up to the [data-canvas-theme] ancestor
                // and read the correct CSS custom properties. Without this, colors are
                // resolved before DOM insertion and fall back to the dawn defaults.
                if (instance.update) {
                    const postMountNode = (store.getState() as KernelState).nodesById[nodeId];
                    if (postMountNode) {
                        const postMountCtx = buildOverlayContext(
                            postMountNode,
                            store,
                            pixelRectRef.current,
                            theme,
                            widgetMode,
                            locale,
                            actionRuntime,
                        );
                        instance.update(postMountCtx);
                    }
                }
            }
        };

        loadAndMount().then(() => {
            if (!cancelled) onRenderState?.(nodeId, 'ready');
        }).catch((err) => {
            console.error(`[GridNodeItem] Failed to load widget (node=${nodeId}):`, err);
            if (cancelled || !contentRef.current) return;
            onRenderState?.(nodeId, 'error');
            const message = err instanceof Error ? err.message : String(err);
            contentRef.current.innerHTML = `
              <div style="padding:8px;color:#c53030;font-size:12px;background:#fff5f5;border:1px solid #feb2b2;border-radius:4px;height:100%;display:flex;align-items:center;justify-content:center;text-align:center">
                <span>Failed to load widget<br/><small>${message}</small></span>
              </div>`;
        });

        return () => {
            cancelled = true;
            overlayRef.current.destroy?.();
            overlayRef.current = {};
        };
        // Re-mount only when widget type or node changes identity; prop changes go through update effect
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [actionRuntime, locale, nodeId, resolveWidget, store, theme, widgetMode, onRenderState]);

    // ── Widget update (props / data / pixelRect / dataSources change) ─────────

    const runtimeSnapshotRef = useRef<NodeRuntimeSnapshot>();
    const getRuntimeSnapshot = useCallback(() => {
        const state = store.getState() as KernelState & Record<string, unknown>;
        const nodeState = state.nodesById[nodeId];
        const dependencies = getNodeRuntimeDependencies(nodeState);
        const next: NodeRuntimeSnapshot = {
            nodeState,
            dataSourceStates: dependencies.dataSourceIds.map((id) => state.dataSources?.[id]),
            variableValues: dependencies.usesVariables ? state.variableValues : undefined,
        };
        if (isSameRuntimeSnapshot(runtimeSnapshotRef.current, next)) {
            return runtimeSnapshotRef.current as NodeRuntimeSnapshot;
        }
        runtimeSnapshotRef.current = next;
        return next;
    }, [nodeId, store]);
    const runtimeSnapshot = useSyncExternalStore(
        useCallback((callback) => store.subscribe(callback), [store]),
        getRuntimeSnapshot,
        getRuntimeSnapshot,
    );
    const nodeState = runtimeSnapshot.nodeState;
    const usesIntrinsicShapeStyle =
        nodeState?.schemaRef?.type === 'basic/straight-line' ||
        nodeState?.schemaRef?.type === 'basic/triangle';
    const nodeBaseStyle = (
        usesIntrinsicShapeStyle && !isCardModeEnabled(nodeState?.schemaRef?.baseStyle as NodeBaseStyle) ? {} : (nodeState?.schemaRef?.baseStyle ?? {})
    ) as NodeBaseStyle;
    const widgetType = nodeState?.schemaRef?.type;
    const isCircle = widgetType === 'basic/circle';
    // Grid cells change aspect ratio at each breakpoint. Keep the symbol
    // centered inside the cell without moving its resize handles or hit area.
    const symbolRatio = isCircle || widgetType === 'basic/triangle' ? 1
        : widgetType === 'industrial/pump' ? 100 / 60
        : widgetType === 'industrial/motor' || widgetType === 'industrial/flow-meter' ? 2
        : undefined;
    const isInlineEditableText = interactive && isBasicTextNode(nodeState);
    const isPreviewClickable = !interactive && isBasicNode(nodeState) && hasClickActions(nodeState);
    const liveText = typeof (nodeState?.schemaRef as any)?.props?.text === 'string'
        ? (nodeState?.schemaRef as any)?.props?.text
        : String((nodeState?.schemaRef as any)?.props?.text ?? '');
    const textProps = ((nodeState?.schemaRef as any)?.props ?? {}) as Record<string, unknown>;
    const outerBorderRadius = typeof nodeBaseStyle.border?.radius === 'number'
        ? nodeBaseStyle.border.radius
        : 0;
    const outerBorderWidth = typeof nodeBaseStyle.border?.width === 'number'
        ? nodeBaseStyle.border.width
        : 0;
    const innerClipRadius = Math.max(outerBorderRadius - outerBorderWidth, 0);
    const themeColorOverrides = createWidgetThemeColorOverrideStyle(
        nodeBaseStyle.background?.color,
    );
    const cardModeEnabled = isCardModeEnabled(nodeBaseStyle);
    const autoCardStyle = isAutoCardStyle(nodeBaseStyle);
    const nodeName = nodeState?.schemaRef?.name;
    const [isInlineEditing, setIsInlineEditing] = React.useState(false);
    const [draftText, setDraftText] = React.useState(liveText);
    const inlineEditorRef = useRef<HTMLTextAreaElement | null>(null);

    useEffect(() => {
        if (!isInlineEditing) {
            setDraftText(liveText);
        }
    }, [isInlineEditing, liveText]);

    useEffect(() => {
        if (!isInlineEditing) return;
        const frame = requestAnimationFrame(() => {
            inlineEditorRef.current?.focus();
            inlineEditorRef.current?.select();
        });
        return () => cancelAnimationFrame(frame);
    }, [isInlineEditing]);

    const commitInlineEdit = useCallback(() => {
        if (!isInlineEditableText || !nodeState) {
            setIsInlineEditing(false);
            return;
        }

        const currentProps = ((nodeState.schemaRef as any)?.props ?? {}) as Record<string, unknown>;
        if ((currentProps.text ?? '') === draftText) {
            setIsInlineEditing(false);
            return;
        }

        (store.getState() as KernelState & {
            updateNode?: (id: string, changes: { props?: Record<string, unknown> }) => void;
        }).updateNode?.(nodeId, {
            props: {
                ...currentProps,
                text: draftText,
            },
        });
        setIsInlineEditing(false);
    }, [draftText, isInlineEditableText, nodeId, nodeState, store]);

    const cancelInlineEdit = useCallback(() => {
        setDraftText(liveText);
        setIsInlineEditing(false);
    }, [liveText]);

    // Derive a stable cache key from node props, data bindings, and geometry.
    const updateKey = nodeState
        ? `${JSON.stringify((nodeState.schemaRef as Record<string, unknown>).props ?? {})}|${JSON.stringify((nodeState.schemaRef as Record<string, unknown>).data ?? [])}|${pixelRect.width}x${pixelRect.height}`
        : '';

    useEffect(() => {
        if (!overlayRef.current.update) return;
        const freshNode = (store.getState() as KernelState).nodesById[nodeId];
        if (!freshNode) return;
        const ctx = buildOverlayContext(
            freshNode,
            store,
            pixelRectRef.current,
            theme,
            widgetMode,
            locale,
            actionRuntime,
        );
        overlayRef.current.update(ctx);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [actionRuntime, locale, runtimeSnapshot, updateKey, theme, themeKey, density, store, widgetMode]);

    // ── Drag handling ─────────────────────────────────────────────────────────

    const dragStartPos = useRef<{ x: number; y: number } | null>(null);

    const handleMouseDown = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
        if (!interactive) return;
        if (isInlineEditing) return;
        // Left button only
        if (e.button !== 0) return;
        if (isInlineEditableText && e.detail >= 2) {
            e.stopPropagation();
            onSelect(nodeId);
            return;
        }
        e.stopPropagation();

        onSelect(nodeId);

        const startX = e.clientX;
        const startY = e.clientY;
        dragStartPos.current = { x: startX, y: startY };
        onDragStart(nodeId, { x: startX, y: startY });

        setDragDelta({ dx: 0, dy: 0 });

        const handleMouseMove = (ev: MouseEvent) => {
            const z = zoom || 1;
            setDragDelta({ dx: (ev.clientX - startX) / z, dy: (ev.clientY - startY) / z });
            onDragMove({ x: ev.clientX, y: ev.clientY });
        };
        const handleMouseUp = () => {
            setDragDelta(null);
            onDragEnd();
            dragStartPos.current = null;
            window.removeEventListener('mousemove', handleMouseMove);
            window.removeEventListener('mouseup', handleMouseUp);
        };
        window.addEventListener('mousemove', handleMouseMove);
        window.addEventListener('mouseup', handleMouseUp);
    }, [interactive, isInlineEditableText, isInlineEditing, nodeId, onDragStart, onDragMove, onDragEnd, onSelect, zoom]);

    const handlePreviewClick = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
        if (!isPreviewClickable) return;
        buildEmit(
            () => (store.getState() as KernelState).nodesById[nodeId]?.schemaRef,
            () => store.getState(),
            undefined,
            actionRuntime,
        )('click', { nativeEvent: e.nativeEvent });
    }, [actionRuntime, isPreviewClickable, nodeId, store]);

    const handleDoubleClick = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
        if (!isInlineEditableText) return;
        e.preventDefault();
        e.stopPropagation();
        onSelect(nodeId);
        setDraftText(liveText);
        setIsInlineEditing(true);
    }, [isInlineEditableText, liveText, nodeId, onSelect]);

    // ── Resize handle handling ────────────────────────────────────────────────

    const buildResizeHandler = useCallback(
        (dir: ResizeHandle) => (e: React.MouseEvent<HTMLDivElement>) => {
            if (!interactive) return;
            e.stopPropagation();
            e.preventDefault();

            const startX = e.clientX;
            const startY = e.clientY;
            onResizeStart(nodeId, dir);
            setResizeDelta({ dx: 0, dy: 0, handle: dir });

            const handleMouseMove = (ev: MouseEvent) => {
                const z = zoom || 1;
                const dy = (ev.clientY - startY) / z;
                const dx = (ev.clientX - startX) / z;
                setResizeDelta({ dx, dy, handle: dir });
                onResizeMove({ dx, dy });
            };
            const handleMouseUp = () => {
                setResizeDelta(null);
                onResizeEnd();
                window.removeEventListener('mousemove', handleMouseMove);
                window.removeEventListener('mouseup', handleMouseUp);
            };
            window.addEventListener('mousemove', handleMouseMove);
            window.addEventListener('mouseup', handleMouseUp);
        },
        [interactive, nodeId, onResizeStart, onResizeMove, onResizeEnd]
    );

    // ── Render ────────────────────────────────────────────────────────────────

    const targetRect = previewPixelRect || pixelRect;

    let renderX = targetRect.x;
    let renderY = targetRect.y;
    let renderW = targetRect.width;
    let renderH = targetRect.height;
    let isInteracting = false;

    if (dragDelta) {
        isInteracting = true;
        renderX += dragDelta.dx;
        renderY += dragDelta.dy;
    } else if (resizeDelta) {
        isInteracting = true;
        const { dx, dy, handle } = resizeDelta;
        if (handle.includes('e')) renderW = Math.max(10, renderW + dx);
        if (handle.includes('s')) renderH = Math.max(10, renderH + dy);
        if (handle.includes('w')) {
            const clampDx = Math.min(dx, renderW - 10);
            renderX += clampDx;
            renderW -= clampDx;
        }
        if (handle.includes('n')) {
            const clampDy = Math.min(dy, renderH - 10);
            renderY += clampDy;
            renderH -= clampDy;
        }
    }

    return (
        <WidgetErrorBoundary widgetType={nodeId}>
            <div
                data-node-id={nodeId}
                data-overlay-node-id={nodeId}
                data-widget-density={widgetDensity(nodeState?.schemaRef?.baseStyle, renderW, density)}
                data-widget-type={nodeState?.schemaRef?.type}
                data-card-index={cardModeEnabled ? (nodeState?.schemaRef?.props as Record<string, unknown>)?.cardIndex as string | undefined : undefined}
                onMouseDown={handleMouseDown}
                onClick={handlePreviewClick}
                onDoubleClick={handleDoubleClick}
                style={{
                    position: 'absolute',
                    left: renderX,
                    top: renderY,
                    width: renderW,
                    height: renderH,
                    boxSizing: 'border-box',
                    outline: isSelected && interactive ? '2px solid #0078d4' : undefined,
                    outlineOffset: -1,
                    cursor: interactive ? (dragDelta ? 'grabbing' : 'move') : (isPreviewClickable ? 'pointer' : 'default'),
                    zIndex: layerIndex + 1,
                    // Remove transition during active dragging/resizing for immediate response
                    transition: isInteracting ? 'none' : 'left 0.2s ease, top 0.2s ease, width 0.2s ease, height 0.2s ease',
                    // baseStyle — applied from user settings in BaseStylePanel
                    backgroundColor: nodeBaseStyle.background?.color
                        ? withColorOpacity(nodeBaseStyle.background.color, nodeBaseStyle.background.opacity)
                        : (autoCardStyle ? AUTO_CARD_STYLE.background : undefined),
                    backgroundImage: nodeBaseStyle.background?.image
                        ? `url(${nodeBaseStyle.background.image})`
                        : undefined,
                    backgroundSize: '100% 100%',
                    backgroundRepeat: 'no-repeat',
                    borderWidth: nodeBaseStyle.border?.width != null
                        ? `${nodeBaseStyle.border.width}px`
                        : (autoCardStyle ? '1px' : undefined),
                    borderColor: nodeBaseStyle.border?.color ?? (autoCardStyle ? AUTO_CARD_STYLE.borderColor : undefined),
                    borderStyle: nodeBaseStyle.border?.width != null
                        ? (nodeBaseStyle.border.style ?? 'solid')
                        : (autoCardStyle ? 'solid' : undefined),
                    borderRadius: isCircle && !cardModeEnabled
                        ? '50%'
                        : nodeBaseStyle.border?.radius != null
                        ? `${outerBorderRadius}px`
                        : (autoCardStyle ? AUTO_CARD_STYLE.radius : undefined),
                    boxShadow: nodeBaseStyle.shadow?.blur != null
                        ? `${nodeBaseStyle.shadow.offsetX ?? 0}px ${nodeBaseStyle.shadow.offsetY ?? 0}px ${nodeBaseStyle.shadow.blur}px ${nodeBaseStyle.shadow.color ?? 'rgba(0,0,0,0.2)'}`
                        : (autoCardStyle ? AUTO_CARD_STYLE.shadow : undefined),
                    opacity: nodeBaseStyle.opacity != null ? nodeBaseStyle.opacity : undefined,
                    ...themeColorOverrides,
                }}
            >
                <div
                    style={{
                        position: 'absolute',
                        inset: 0,
                        ...(symbolRatio && !cardModeEnabled ? {
                            margin: 'auto',
                            width: Math.min(renderW, renderH * symbolRatio),
                            height: Math.min(renderH, renderW / symbolRatio),
                        } : {}),
                        boxSizing: 'border-box',
                        borderRadius: isCircle && !cardModeEnabled
                            ? '50%'
                            : nodeBaseStyle.border?.radius != null
                            ? `${innerClipRadius}px`
                            : autoCardStyle ? AUTO_CARD_STYLE.radius : undefined,
                        overflow: 'hidden',
                        padding: nodeBaseStyle.padding != null ? `${nodeBaseStyle.padding}px` : (autoCardStyle ? AUTO_CARD_STYLE.padding : undefined),
                        display: cardModeEnabled ? 'flex' : undefined,
                        flexDirection: cardModeEnabled ? 'column' : undefined,
                    }}
                >
                    {cardModeEnabled ? (
                        <WidgetCardHeader
                            card={nodeBaseStyle.card}
                            nodeName={nodeName}
                            titleColor={autoCardStyle ? AUTO_CARD_STYLE.titleColor : undefined}
                            subtitleColor={autoCardStyle ? AUTO_CARD_STYLE.subtitleColor : undefined}
                        />
                    ) : null}
                    {/* Widget content mount point */}
                    <div
                        ref={contentRef}
                        style={{
                            ...(cardModeEnabled && symbolRatio === 1 ? {
                                containerType: 'size',
                                display: 'grid',
                                placeItems: 'center',
                                gridTemplateColumns: '100%',
                                gridTemplateRows: '100%',
                            } : {}),
                            width: '100%',
                            height: cardModeEnabled ? undefined : '100%',
                            flex: cardModeEnabled ? '1 1 auto' : undefined,
                            minHeight: cardModeEnabled ? 0 : undefined,
                            overflow: 'hidden',
                            pointerEvents: interactive ? 'none' : 'auto',
                        }}
                    />

                    {isInlineEditing && (
                        <textarea
                            ref={inlineEditorRef}
                            value={draftText}
                            onChange={(e) => setDraftText(e.target.value)}
                            onBlur={commitInlineEdit}
                            onKeyDown={(e) => {
                                if (e.key === 'Escape') {
                                    e.preventDefault();
                                    cancelInlineEdit();
                                }
                                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                                    e.preventDefault();
                                    commitInlineEdit();
                                }
                            }}
                            style={{
                                position: 'absolute',
                                inset: 0,
                                width: '100%',
                                height: '100%',
                                padding: '6px 8px',
                                margin: 0,
                                border: '1px solid #6965db',
                                borderRadius: 6,
                                outline: 'none',
                                resize: 'none',
                                overflow: 'hidden',
                                background: 'rgba(255,255,255,0.96)',
                                color: String(textProps.fill ?? '#333333'),
                                fontSize: `${Number(textProps.fontSize ?? 16)}px`,
                                fontFamily: String(textProps.fontFamily ?? 'Inter, Noto Sans SC, Noto Sans, sans-serif'),
                                fontWeight: String(textProps.fontWeight ?? 'normal'),
                                fontStyle: String(textProps.fontStyle ?? 'normal'),
                                textAlign: (textProps.textAlign as React.CSSProperties['textAlign']) ?? 'left',
                                lineHeight: String(textProps.lineHeight ?? 1.4),
                                letterSpacing: `${Number(textProps.letterSpacing ?? 0)}px`,
                                boxSizing: 'border-box',
                                zIndex: 20,
                            }}
                        />
                    )}
                </div>

                {/* Resize handles — only visible when selected in interactive mode */}
                {isSelected && interactive && !isInlineEditing && RESIZE_HANDLES.map(({ dir, style }) => (
                    <div
                        key={dir}
                        onMouseDown={buildResizeHandler(dir)}
                        style={{ ...HANDLE_BASE_STYLE, ...style }}
                    />
                ))}
            </div>
        </WidgetErrorBoundary>
    );
};

export default React.memo(GridNodeItem, (prev, next) => {
    return (
        prev.nodeId === next.nodeId &&
        prev.layerIndex === next.layerIndex &&
        prev.interactive === next.interactive &&
        prev.isSelected === next.isSelected &&
        prev.theme === next.theme &&
        prev.density === next.density && prev.themeKey === next.themeKey &&
        prev.pixelRect.x === next.pixelRect.x &&
        prev.pixelRect.y === next.pixelRect.y &&
        prev.pixelRect.width === next.pixelRect.width &&
        prev.pixelRect.height === next.pixelRect.height &&
        prev.previewPixelRect?.x === next.previewPixelRect?.x &&
        prev.previewPixelRect?.y === next.previewPixelRect?.y &&
        prev.previewPixelRect?.width === next.previewPixelRect?.width &&
        prev.previewPixelRect?.height === next.previewPixelRect?.height &&
        prev.zoom === next.zoom &&
        // We know callbacks from useGridLayout and store are stable by design
        prev.store === next.store
    );
});
