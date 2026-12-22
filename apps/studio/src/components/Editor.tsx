import React, {
  useState,
  useEffect,
  useMemo,
  useCallback,
  useImperativeHandle,
  useRef,
} from 'react';
import { useTranslation } from 'react-i18next';
import { useSyncExternalStore } from 'react';
import { useAuth } from '@/lib/auth/AuthContext';
import { useProject } from '@/contexts/ProjectContext';
import { dataSourceManager, store } from '../lib/store';
import { syncPlatformAlarmBindings } from '../lib/platformDatasourceBindings';
import type { KernelState, KernelStore } from '@thingsvis/kernel';
import { validateCanvasTheme, type NodeSchemaType } from '@thingsvis/schema';

import { EditorTopNav } from './EditorTopNav';
import { HelpDialog } from './HelpDialog';
import { EditorBottomBar } from './EditorBottomBar';
import { ShortcutHelpPanel } from './ShortcutHelpPanel';
import { ProjectDialog } from './ProjectDialog';
import { VariablesPanel } from './Modals/VariablesPanel';
import { ShareDashboardDialog } from './dashboard/ShareDashboardDialog';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

import ComponentsList from './LeftPanel/ComponentsList';
import LayerPanel from './LeftPanel/LayerPanel';
import DeviceLibraryPanel from './LeftPanel/DeviceLibraryPanel';
import PropsPanel from './RightPanel/PropsPanel';
import { CanvasSettingsPanel } from './RightPanel/CanvasSettingsPanel';
import { WorkspaceEngine, type Tool } from './WorkspaceEngine';
import { ErrorBoundary } from './ErrorBoundary';

import {
  useProjectBootstrap,
  type CanvasConfigSchema,
  generateId,
} from '../hooks/useProjectBootstrap';
import { buildHashRoute, openDataSources as navigateToDataSources } from '../lib/embed/navigation';
import { useEditorStartup } from '../hooks/useEditorStartup';
import { useEditorSync } from '../hooks/useEditorSync';
import { useEditorDragDrop } from '../hooks/useEditorDragDrop';
import type { ProjectFile } from '../lib/storage/schemas';
import { commandRegistry, useKeyboardShortcuts, registerDefaultCommands } from '../lib/commands';
import { getResolvedWidget, loadWidget } from '../lib/registry/componentLoader';
import { getWidgetControls } from '../lib/registry/getControls';
import {
  buildFormatBrushPatch,
  createFormatBrushSnapshot,
  type FormatBrushSnapshot,
} from '../lib/formatBrush';
import { syncShapeStylePatch } from '../lib/shapeStyleSync';
import { deriveCanvasBackgroundState } from '../lib/canvasBackground';
import { nudgeSelection } from '../lib/canvas/nudgeSelection';
import {
  generateThumbnailFromElement,
  resolveThumbnailBackgroundColor,
} from '../lib/storage/thumbnail';

import {
  MousePointer2,
  Square,
  Circle,
  ArrowRight,
  ImageIcon,
  Hand,
  Layers,
  Grid3x3,
  X,
  Server,
} from 'lucide-react';
import { initEmbedModeFromUrl } from '../embed/message-router';
import { STORAGE_CONSTANTS } from '../lib/storage/constants';
import EditorStartupOverlay from './LoadingScreen/EditorStartupOverlay';
import { LocalIconPickerHost } from './RightPanel/LocalIconPicker';
import {
  getBackendProjectIdFromEditorUrl,
  getMergedEditorUrlParams,
  isEmbeddedEditorUrl,
} from '../lib/embed/editorUrlParams';
import { resolveEditorServiceConfig } from '../lib/embedded/service-config';

type Language = string;
function DataPanel(_props: { store: typeof store; language: Language }) {
  return null;
}

export interface EditorProps {
  embedVisibility?: {
    showLibrary: boolean;
    showProps: boolean;
    showTopLeft: boolean;
    showToolbar: boolean;
    showTopRight: boolean;
    hideProjectDialog?: boolean;
  };
  isWidgetMode?: boolean;
  onStrategySave?: () => void;
}

export interface EditorHandle {
  getProjectState: () => any;
  getCanvasConfig: () => CanvasConfigSchema;
}

type FormatBrushState = {
  active: boolean;
  snapshot: FormatBrushSnapshot | null;
};

declare global {
  interface Window {
    __THINGSVIS_DEV__?: {
      store: typeof store;
      getState: () => KernelState;
      selectNode: (nodeId: string | null) => void;
      selectNodes: (nodeIds: string[]) => void;
      updateNode: (nodeId: string, changes: any) => void;
    };
  }
}

const Editor = React.forwardRef<EditorHandle, EditorProps>(function Editor(props, ref) {
  const {
    isAuthenticated,
    user,
    logout,
    isLoading: authLoading,
    storageMode,
    authChannel,
  } = useAuth();
  const { currentProject, switchProject } = useProject();

  const [activeTool, setActiveTool] = useState<Tool>('select');
  const [isDarkMode, setIsDarkMode] = useState(true);
  const [leftPanelTab, setLeftPanelTab] = useState<'components' | 'devices' | 'layers'>(
    'components',
  );
  const [searchQuery, setSearchQuery] = useState('');
  const { t, i18n } = useTranslation('editor');
  const language = (i18n.resolvedLanguage ?? i18n.language) as string;
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [showProjectDialog, setShowProjectDialog] = useState(false);
  const [showHelpDialog, setShowHelpDialog] = useState(false);
  const [showVariablesPanel, setShowVariablesPanel] = useState(false);
  const [showShareDialog, setShowShareDialog] = useState(false);
  const [formatBrush, setFormatBrush] = useState<FormatBrushState>({
    active: false,
    snapshot: null,
  });
  const [hasSelectedDashboard, setHasSelectedDashboard] = useState(() => {
    try {
      return !!localStorage.getItem(STORAGE_CONSTANTS.CURRENT_PROJECT_ID_KEY);
    } catch {
      return false;
    }
  });

  const [confirmLayoutSwitch, setConfirmLayoutSwitch] = useState<{
    open: boolean;
    newMode: 'fixed' | 'infinite' | 'grid';
    onConfirm: () => void;
  }>({ open: false, newMode: 'fixed', onConfirm: () => {} });

  const embedVisibility = useMemo(() => {
    const params = getMergedEditorUrlParams();
    const isEmbedded = isEmbeddedEditorUrl() || !!props.embedVisibility;
    const serviceConfig = resolveEditorServiceConfig();
    const showTopLeft = props.embedVisibility?.showTopLeft ?? params.get('showTopLeft') !== '0';
    // 物模型 Web 图表配置场景不需要「选择设备」面板
    const showDeviceLibrary = serviceConfig.context !== 'device-template';
    return {
      isEmbedded,
      showLibrary: props.embedVisibility?.showLibrary ?? params.get('showLibrary') !== '0',
      showProps: props.embedVisibility?.showProps ?? params.get('showProps') !== '0',
      showTopLeft,
      forceShowMenu: serviceConfig.context === 'device-template' && !showTopLeft,
      showToolbar: props.embedVisibility?.showToolbar ?? params.get('showToolbar') !== '0',
      showTopRight: props.embedVisibility?.showTopRight ?? params.get('showTopRight') !== '0',
      hideProjectDialog: props.embedVisibility?.hideProjectDialog ?? false,
      showDeviceLibrary,
    };
  }, [props.embedVisibility]);
  const hasVisibleTopNav =
    embedVisibility.showTopLeft || embedVisibility.showTopRight || embedVisibility.forceShowMenu;
  const activeLeftPanelTab =
    leftPanelTab === 'devices' && !embedVisibility.showDeviceLibrary ? 'components' : leftPanelTab;
  const urlBackendProjectId = useMemo(() => getBackendProjectIdFromEditorUrl() ?? undefined, []);

  const kernelState = useSyncExternalStore(
    useCallback((subscribe) => store.subscribe(subscribe), []),
    () => store.getState() as KernelState,
  );
  const selectedElement = kernelState.selection.nodeIds[0] || null;
  const selectedNode = selectedElement
    ? ((kernelState.nodesById[selectedElement]?.schemaRef as NodeSchemaType | undefined) ?? null)
    : null;

  useEffect(() => {
    const isDark = document.documentElement.classList.contains('dark');
    setIsDarkMode(isDark);
  }, []);

  const embedInitializedRef = useRef(false);
  useEffect(() => {
    if (embedVisibility.isEmbedded && !embedInitializedRef.current) {
      embedInitializedRef.current = true;
      initEmbedModeFromUrl(isAuthenticated);
    }
  }, [embedVisibility.isEmbedded, isAuthenticated]);

  useEffect(() => {
    if (authLoading || !isAuthenticated || embedVisibility.isEmbedded) return;
    if (authChannel === 'browser' && storageMode === 'cloud' && !hasSelectedDashboard) {
      setShowProjectDialog(true);
    }
  }, [
    authChannel,
    authLoading,
    isAuthenticated,
    storageMode,
    hasSelectedDashboard,
    embedVisibility.isEmbedded,
  ]);

  const initialZoom = useMemo(() => {
    const value = Number(getMergedEditorUrlParams().get('initialZoom'));
    return Number.isFinite(value) && value >= 0.1 && value <= 2 ? Math.round(value * 100) : null;
  }, []);
  const [zoom, setZoom] = useState(initialZoom ?? 80);
  const [shouldAutoFit, setShouldAutoFit] = useState(initialZoom === null);
  const [fitRequest, setFitRequest] = useState(0);
  const [zoomInput, setZoomInput] = useState((initialZoom ?? 80).toString());
  const [showRightPanel, setShowRightPanel] = useState(true);
  const [showLeftPanel, setShowLeftPanel] = useState(() => {
    return embedVisibility.showLibrary;
  });

  useEffect(() => {
    setZoomInput(zoom.toString());
  }, [zoom]);

  const handleZoomChange = useCallback((nextZoom: number) => {
    setShouldAutoFit(false);
    setZoom(nextZoom);
  }, []);

  const handleZoomInputBlur = () => {
    let value = parseInt(zoomInput.replace(/[^0-9]/g, ''), 10);
    if (isNaN(value)) value = 100;
    value = Math.max(10, Math.min(200, value));
    handleZoomChange(value);
    setZoomInput(value.toString());
  };

  const handleZoomInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      handleZoomInputBlur();
      e.currentTarget.blur();
    }
  };

  useEffect(() => {
    if (selectedElement) {
      setShowRightPanel(true);
    }
  }, [selectedElement]);

  useEffect(() => {
    if (!embedVisibility.showLibrary) {
      setShowLeftPanel(false);
      return;
    }
    if (!embedVisibility.showTopRight) {
      setShowLeftPanel(true);
    }
  }, [embedVisibility.showLibrary, embedVisibility.showTopRight]);

  useEffect(() => {
    if (process.env.NODE_ENV !== 'development') return;

    window.__THINGSVIS_DEV__ = {
      store,
      getState: () => store.getState() as KernelState,
      selectNode: (nodeId) => {
        store.getState().selectNode(nodeId);
      },
      selectNodes: (nodeIds) => {
        store.getState().selectNodes(nodeIds);
      },
      updateNode: (nodeId, changes) => {
        store.getState().updateNode(nodeId, changes);
      },
    };

    return () => {
      delete window.__THINGSVIS_DEV__;
    };
  }, []);

  const toggleLeftPanel = useCallback(() => setShowLeftPanel((prev) => !prev), []);
  const clearFormatBrush = useCallback(() => {
    setFormatBrush({ active: false, snapshot: null });
  }, []);

  const {
    canvasConfig,
    setCanvasConfig,
    projectId,
    getProjectState,
    isBootstrapping,
    isAwaitingEmbedInit,
    bootstrapSummary,
    bootstrappingRef,
    canvasInitializedRef,
  } = useProjectBootstrap({
    embedVisibility,
    isAuthenticated,
    storageMode,
    hasSelectedDashboard,
    setShowProjectDialog,
    currentProject,
    switchProject,
  });

  const previousBindingNodes = useRef<KernelState['nodesById'] | undefined>(undefined);
  useEffect(() => {
    if (
      isBootstrapping ||
      !embedVisibility.isEmbedded ||
      resolveEditorServiceConfig().provider !== 'thingspanel'
    ) {
      previousBindingNodes.current = undefined;
      return;
    }
    syncPlatformAlarmBindings(
      dataSourceManager,
      kernelState.nodesById,
      previousBindingNodes.current,
    );
    previousBindingNodes.current = kernelState.nodesById;
  }, [isBootstrapping, embedVisibility.isEmbedded, kernelState.nodesById]);

  const isWidgetMode =
    props.isWidgetMode ??
    (embedVisibility.isEmbedded && (projectId === 'widget' || projectId.startsWith('embed-')));

  const prepareProjectForSave = useCallback(
    async (project: ProjectFile) => {
      const canvasHost = document.querySelector<HTMLElement>('[data-testid="studio-canvas"]');
      if (!canvasHost) return project;

      // Grid mode renders the real artboard inside an editor viewport that applies
      // zoom, centering, scrollbars, and padding. Capture the deepest canvas-theme
      // node so the cover represents the dashboard itself instead of the workspace
      // shell around it. Legacy canvas modes have no nested node and keep using the
      // host as the fallback target.
      const canvasElement =
        Array.from(canvasHost.querySelectorAll<HTMLElement>('[data-canvas-theme]')).at(-1) ??
        canvasHost;

      try {
        const backgroundColor = resolveThumbnailBackgroundColor(canvasElement);
        const thumbnail = await generateThumbnailFromElement(canvasElement, {
          width: 800,
          height: 450,
          quality: 0.72,
          backgroundColor,
          sourceWidth: project.canvas.mode === 'grid' ? undefined : project.canvas.width,
          sourceHeight: project.canvas.mode === 'grid' ? undefined : project.canvas.height,
          // Fixed/infinite canvases paint the artboard behind the widget layer.
          // The widget layer is captured at its natural size, so composite the
          // configured background into the thumbnail separately.
          background:
            project.canvas.mode === 'grid' ? undefined : (project.canvas.background ?? {}),
        });

        if (!thumbnail || thumbnail === project.meta.thumbnail) return project;
        // Keep the settings preview in sync with the image sent to the host.
        // This derived update must not mark the project dirty again.
        setCanvasConfig((current) =>
          current.id === project.meta.id ? { ...current, thumbnail } : current,
        );
        return {
          ...project,
          meta: {
            ...project.meta,
            thumbnail,
          },
        };
      } catch (error) {
        console.warn('[Editor] Failed to generate dashboard thumbnail:', error);
        return project;
      }
    },
    [setCanvasConfig],
  );

  const { saveState, markDirty, saveNow } = useEditorSync({
    projectId,
    cloudProjectId: currentProject?.id ?? urlBackendProjectId,
    getProjectState,
    isBootstrapping,
    isEmbedded: embedVisibility.isEmbedded,
    isWidgetMode,
    setCanvasConfig,
    canvasConfig,
    canvasInitializedRef,
    bootstrappingRef,
    prepareProjectForSave,
  });

  const { startup, isReady: isStartupReady } = useEditorStartup({
    authResolved: !authLoading,
    isBootstrapping,
    projectLoaded: bootstrapSummary.projectLoaded,
    widgetTypes: bootstrapSummary.widgetTypes,
  });
  const shouldRenderEditorShell =
    !embedVisibility.isEmbedded || (!isAwaitingEmbedInit && isStartupReady);

  const { handleAddNode, onDropComponent } = useEditorDragDrop(markDirty);

  useImperativeHandle(
    ref,
    () => ({
      getProjectState,
      getCanvasConfig: () => canvasConfig,
    }),
    [getProjectState, canvasConfig],
  );

  const temporalSnapshot = useSyncExternalStore(
    useCallback((subscribe) => store.temporal.subscribe(subscribe), []),
    () => store.temporal.getState(),
    () => store.temporal.getState(),
  );

  const { canUndo, canRedo } = useMemo(() => {
    const past = temporalSnapshot.pastStates ?? [];
    const future = temporalSnapshot.futureStates ?? [];
    return {
      canUndo: past.length > 0,
      canRedo: future.length > 0,
    };
  }, [temporalSnapshot]);

  const handleUndo = useCallback(() => store.temporal.getState().undo(), []);
  const handleRedo = useCallback(() => store.temporal.getState().redo(), []);
  const nudgeSelectionBy = useCallback(
    (delta: { x: number; y: number }) => {
      const kernel = store.getState();
      const didMove = nudgeSelection(kernel, delta);
      if (didMove) {
        markDirty();
      }
    },
    [markDirty],
  );

  const openPreview = useCallback(async () => {
    await saveNow();
    if (embedVisibility.isEmbedded) {
      window.location.hash = buildHashRoute('#/preview', {
        preserveCurrentParams: true,
        params: { projectId, resumeSession: null },
      });
      return;
    }
    const previewHash = `#/preview?projectId=${encodeURIComponent(projectId)}`;
    const previewWindow = window.open('about:blank', '_blank');
    const url = new URL(window.location.href);
    url.hash = previewHash;
    if (previewWindow) {
      previewWindow.location.href = url.toString();
      previewWindow.focus?.();
      return;
    }
    window.location.hash = previewHash;
  }, [projectId, saveNow, embedVisibility.isEmbedded]);

  const openDataSources = useCallback(() => {
    navigateToDataSources({
      isEmbedded: embedVisibility.isEmbedded,
      projectId,
      currentHash: window.location.hash,
      location: window.location,
      openWindow: window.open.bind(window),
    });
  }, [embedVisibility.isEmbedded, projectId]);

  const openPublish = useCallback(async () => {
    await saveNow();
    // Implementation omitted for brevity
  }, [saveNow]);

  const toggleTheme = () => {
    setIsDarkMode(!isDarkMode);
    document.documentElement.classList.toggle('dark');
  };

  const handleToolChange = useCallback(
    (tool: Tool) => {
      if (formatBrush.active) {
        clearFormatBrush();
      }
      setActiveTool(tool);
    },
    [clearFormatBrush, formatBrush.active],
  );

  const handleToggleGrid = useCallback(() => {
    setCanvasConfig((prev) => ({ ...prev, gridEnabled: !prev.gridEnabled }));
  }, [setCanvasConfig]);

  const handleToggleFormatBrush = useCallback(async () => {
    if (formatBrush.active) {
      clearFormatBrush();
      return;
    }

    if (!selectedNode) return;

    let widgetEntry = getResolvedWidget(selectedNode.type);
    if (!widgetEntry) {
      try {
        widgetEntry = (await loadWidget(selectedNode.type)).entry;
      } catch {
        widgetEntry = null;
      }
    }

    const controls = getWidgetControls(widgetEntry ?? undefined).controls;
    const snapshot = createFormatBrushSnapshot(selectedNode, controls);

    setActiveTool('select');
    setFormatBrush({
      active: true,
      snapshot,
    });
  }, [clearFormatBrush, formatBrush.active, selectedNode]);

  const handleApplyFormatBrush = useCallback(
    (targetNodeId: string) => {
      if (!formatBrush.active || !formatBrush.snapshot) return false;

      const targetNode = store.getState().nodesById[targetNodeId]?.schemaRef as
        | NodeSchemaType
        | undefined;
      if (!targetNode) return false;

      const patch = buildFormatBrushPatch(formatBrush.snapshot, targetNode);
      const syncedPatch = syncShapeStylePatch(
        targetNode.type,
        patch,
        (targetNode.props ?? {}) as Record<string, unknown>,
      );
      if (!syncedPatch.baseStyle && !syncedPatch.props) return false;

      store.getState().updateNode(targetNodeId, syncedPatch);
      markDirty();
      return true;
    },
    [formatBrush.active, formatBrush.snapshot, markDirty],
  );

  useEffect(() => {
    if (!formatBrush.active) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      clearFormatBrush();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [clearFormatBrush, formatBrush.active]);

  useEffect(() => {
    registerDefaultCommands({
      saveProject: async () => await saveNow(),
      getKernelState: () => store.getState() as KernelState,
      deleteNodes: (ids) => store.getState().removeNodes(ids),
      undo: () => store.temporal.getState().undo(),
      redo: () => store.temporal.getState().redo(),
      canUndo: () => {
        const past = (store.temporal.getState().pastStates ?? []) as unknown[];
        return past.length > 0;
      },
      canRedo: () => {
        const future = (store.temporal.getState().futureStates ?? []) as unknown[];
        return future.length > 0;
      },
      bringSelectionForward: () => {
        const state = store.getState();
        const selectedIds = state.selection.nodeIds.filter((id) => Boolean(state.nodesById[id]));
        if (selectedIds.length === 0) return;
        state.bringForward(selectedIds);
      },
      sendSelectionBackward: () => {
        const state = store.getState();
        const selectedIds = state.selection.nodeIds.filter((id) => Boolean(state.nodesById[id]));
        if (selectedIds.length === 0) return;
        state.sendBackward(selectedIds);
      },
      nudgeSelectionBy,
      showShortcutsPanel: () => setShowShortcuts(true),
      setTool: (tool) => handleToolChange(tool as Tool),
      openProjectDialog: () => setShowProjectDialog(true),
      openPreview,
      logout: () => {
        logout();
        window.location.hash = '#/';
      },
      applyNodeInsertAndSelect: (nodes, selectIds) => {
        const kernel = store.getState();
        kernel.addNodes(nodes);
        kernel.selectNodes(selectIds);
      },
    });
  }, [saveNow, projectId, openPreview, handleToolChange, logout, nudgeSelectionBy]);

  useKeyboardShortcuts({ registry: commandRegistry });

  const tools = useMemo(
    () => [
      { id: 'select' as Tool, icon: MousePointer2, label: t('toolbar.select') },
      { id: 'rectangle' as Tool, icon: Square, label: t('toolbar.rectangle') },
      { id: 'circle' as Tool, icon: Circle, label: t('toolbar.circle') },
      { id: 'line' as Tool, icon: ArrowRight, label: t('toolbar.line') },
      { id: 'pan' as Tool, icon: Hand, label: t('toolbar.pan') },
      { id: 'image' as Tool, icon: ImageIcon, label: t('toolbar.image') },
    ],
    [t],
  );

  return (
    <div
      className={
        isDarkMode
          ? 'dark relative min-h-screen overflow-hidden'
          : 'relative min-h-screen overflow-hidden'
      }
    >
      <div className="absolute inset-0 bg-background" />

      {shouldRenderEditorShell && (
        <ErrorBoundary>
          <WorkspaceEngine
            canvasConfig={canvasConfig}
            locale={language}
            activeTool={activeTool}
            setActiveTool={handleToolChange}
            zoom={zoom}
            setZoom={handleZoomChange}
            shouldAutoFit={shouldAutoFit}
            fitRequest={fitRequest}
            embedVisibility={embedVisibility}
            showLeftPanel={showLeftPanel}
            showRightPanel={showRightPanel}
            markDirty={markDirty}
            formatBrushActive={formatBrush.active}
            onApplyFormatBrush={handleApplyFormatBrush}
          />
        </ErrorBoundary>
      )}
      <EditorStartupOverlay startup={startup} visible={!isStartupReady} />

      {shouldRenderEditorShell && (
        <EditorTopNav
          canvasMode={canvasConfig.mode}
          tools={tools}
          activeTool={activeTool}
          isDarkMode={isDarkMode}
          isEmbedded={embedVisibility.isEmbedded}
          showTopLeft={embedVisibility.showTopLeft}
          forceShowMenu={embedVisibility.forceShowMenu}
          showToolbar={embedVisibility.showToolbar}
          showTopRight={embedVisibility.showTopRight}
          showRightPanel={showRightPanel}
          showLibrary={embedVisibility.showLibrary}
          isFullscreen={!!document.fullscreenElement}
          gridVisible={canvasConfig.gridEnabled}
          canUseFormatBrush={Boolean(selectedNode)}
          formatBrushActive={formatBrush.active}
          saveStatus={saveState.status}
          lastSavedAt={saveState.lastSavedAt}
          saveError={saveState.error}
          isSaving={saveState.status === 'saving'}
          isAuthenticated={isAuthenticated}
          authLoading={authLoading}
          user={user}
          projectName={canvasConfig.name}
          projectId={projectId}
          onToolChange={handleToolChange}
          onProjectNameChange={(name: string) => setCanvasConfig({ ...canvasConfig, name })}
          onSave={() => saveNow()}
          onUserEdit={markDirty}
          onPreview={openPreview}
          onPublish={openPublish}
          onToggleTheme={toggleTheme}
          onToggleGrid={handleToggleGrid}
          onToggleFormatBrush={handleToggleFormatBrush}
          onToggleRightPanel={() => setShowRightPanel(true)}
          showLeftPanel={showLeftPanel}
          onToggleLeftPanel={toggleLeftPanel}
          onToggleFullscreen={() => {
            if (!document.fullscreenElement)
              document.documentElement.requestFullscreen().catch(() => {});
            else if (document.exitFullscreen) document.exitFullscreen();
          }}
          onOpenProjectDialog={() => setShowProjectDialog(true)}
          onOpenVariables={() => setShowVariablesPanel(true)}
          onOpenHelp={() => setShowHelpDialog(true)}
          onOpenDataSources={openDataSources}
          onLogout={() => {
            logout();
            window.location.hash = '#/';
          }}
          onLogin={() => (window.location.hash = '#/login')}
          onShare={() => setShowShareDialog(true)}
        />
      )}

      {shouldRenderEditorShell && embedVisibility.showLibrary && showLeftPanel && (
        <aside
          className={`absolute left-4 ${embedVisibility.isEmbedded ? (hasVisibleTopNav ? 'top-20' : 'top-4') : 'top-20'} bottom-4 z-40 w-72`}
        >
          <div className="glass rounded-xl shadow-2xl border border-border/50 h-full flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-2 py-2 border-b border-border/50">
              <div className="flex flex-1">
                <button
                  onClick={() => setLeftPanelTab('components')}
                  className={`flex-1 flex items-center justify-center gap-2 px-2 py-2 text-sm font-medium transition-all rounded-lg ${activeLeftPanelTab === 'components' ? 'text-foreground bg-accent/80 shadow-sm' : 'text-muted-foreground hover:text-foreground hover:bg-accent/40'}`}
                  title={t('leftPanel.library')}
                >
                  <Grid3x3 className="h-4 w-4" />
                </button>
                {embedVisibility.showDeviceLibrary && (
                  <button
                    onClick={() => setLeftPanelTab('devices')}
                    className={`flex-1 flex items-center justify-center gap-2 px-2 py-2 text-sm font-medium transition-all rounded-lg ${activeLeftPanelTab === 'devices' ? 'text-foreground bg-accent/80 shadow-sm' : 'text-muted-foreground hover:text-foreground hover:bg-accent/40'}`}
                    title={t('leftPanel.devices', '设备图表')}
                  >
                    <Server className="h-4 w-4" />
                  </button>
                )}
                <button
                  onClick={() => setLeftPanelTab('layers')}
                  className={`flex-1 flex items-center justify-center gap-2 px-2 py-2 text-sm font-medium transition-all rounded-lg ${activeLeftPanelTab === 'layers' ? 'text-foreground bg-accent/80 shadow-sm' : 'text-muted-foreground hover:text-foreground hover:bg-accent/40'}`}
                  title={t('leftPanel.layers')}
                >
                  <Layers className="h-4 w-4" />
                </button>
              </div>
              {(embedVisibility.showTopRight || embedVisibility.forceShowMenu) && (
                <button
                  className="p-1.5 ml-2 hover:bg-accent rounded-lg transition-colors"
                  onClick={() => setShowLeftPanel(false)}
                  title={t('common.close')}
                  aria-label={t('common.close')}
                >
                  <X className="h-4 w-4 text-muted-foreground" />
                </button>
              )}
            </div>
            <div className="flex-1 overflow-y-auto p-3">
              {activeLeftPanelTab === 'components' ? (
                <div>
                  <ComponentsList
                    onInsert={handleAddNode}
                    selection={kernelState.selection.nodeIds
                      .map((id) => kernelState.nodesById[id]?.schemaRef as NodeSchemaType)
                      .filter(Boolean)}
                    insert={(nodes) => {
                      store.getState().addNodes(nodes);
                      markDirty();
                    }}
                  />
                </div>
              ) : activeLeftPanelTab === 'devices' ? (
                <DeviceLibraryPanel />
              ) : activeLeftPanelTab === 'layers' ? (
                <LayerPanel
                  store={store}
                  language={language}
                  searchQuery={searchQuery}
                  onUserEdit={markDirty}
                />
              ) : (
                <DataPanel store={store} language={language} />
              )}
            </div>
          </div>
        </aside>
      )}

      {shouldRenderEditorShell && (
        <EditorBottomBar
          zoom={zoom}
          zoomInput={zoomInput}
          canUndo={canUndo}
          canRedo={canRedo}
          showLeftPanel={showLeftPanel}
          showProps={embedVisibility.showProps}
          showRightPanel={showRightPanel}
          canvasWidth={canvasConfig.width}
          canvasHeight={canvasConfig.height}
          onZoomChange={handleZoomChange}
          onZoomInputChange={setZoomInput}
          onZoomInputBlur={handleZoomInputBlur}
          onZoomInputKeyDown={handleZoomInputKeyDown}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onShowShortcuts={() => setShowShortcuts(true)}
        />
      )}

      {shouldRenderEditorShell && embedVisibility.showProps && showRightPanel && (
        <aside
          className={`absolute right-4 ${embedVisibility.isEmbedded ? (hasVisibleTopNav ? 'top-20' : 'top-4') : 'top-20'} bottom-4 w-80 z-40`}
        >
          <div className="glass rounded-xl shadow-2xl border border-border/50 h-full flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-border/50">
              <h2 className="text-sm font-semibold">{t('propsPanel.title')}</h2>
              <button
                className="p-1.5 hover:bg-accent/80 rounded-lg transition-colors"
                onClick={() => {
                  if (selectedElement) store.getState().selectNode(null);
                  else setShowRightPanel(false);
                }}
              >
                <X className="h-4 w-4 text-muted-foreground" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {selectedElement ? (
                <PropsPanel
                  nodeId={selectedElement}
                  kernelStore={store as unknown as KernelStore}
                  onUserEdit={markDirty}
                />
              ) : (
                <CanvasSettingsPanel
                  canvasConfig={canvasConfig}
                  onConfigChange={setCanvasConfig}
                  onLayoutModeChange={(newMode: 'fixed' | 'infinite' | 'grid') => {
                    const hasNodes = Object.keys(store.getState().nodesById).length > 0;
                    if (embedVisibility.isEmbedded || !hasNodes) {
                      return true;
                    }
                    setConfirmLayoutSwitch({
                      open: true,
                      newMode,
                      onConfirm: () => {
                        store.getState().loadPage({
                          id: canvasConfig.id,
                          type: 'page' as const,
                          version: '1.0.0',
                          nodes: [],
                          config: {
                            mode: newMode,
                            width: canvasConfig.width,
                            height: canvasConfig.height,
                            theme: canvasConfig.theme as any,
                            themeOverrides: canvasConfig.themeOverrides,
                          },
                        });
                        setCanvasConfig((prev) => ({ ...prev, mode: newMode }));
                        markDirty();
                      },
                    });
                    return false;
                  }}
                  onClearCanvas={() => {}}
                  onMarkDirty={markDirty}
                  onZoomReset={() => {
                    setTimeout(() => {
                      setShouldAutoFit(initialZoom === null);
                      setZoom(initialZoom ?? 80);
                      setZoomInput((initialZoom ?? 80).toString());
                      setFitRequest((request) => request + 1);
                    }, 50);
                  }}
                />
              )}
            </div>
          </div>
        </aside>
      )}

      <ShortcutHelpPanel open={showShortcuts} onClose={() => setShowShortcuts(false)} />

      <Dialog
        open={confirmLayoutSwitch.open}
        onOpenChange={(open) => setConfirmLayoutSwitch((prev) => ({ ...prev, open }))}
      >
        <DialogContent showCloseButton={false} className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>{t('alerts.switchLayoutTitle')}</DialogTitle>
            <DialogDescription>{t('alerts.switchLayoutConfirm')}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setConfirmLayoutSwitch((prev) => ({ ...prev, open: false }))}
            >
              {t('common.cancel')}
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                confirmLayoutSwitch.onConfirm();
                setConfirmLayoutSwitch((prev) => ({ ...prev, open: false }));
              }}
            >
              {t('common.confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <VariablesPanel
        open={showVariablesPanel}
        onOpenChange={setShowVariablesPanel}
        store={store as unknown as KernelStore}
        onDirty={markDirty}
      />
      <ProjectDialog
        open={showProjectDialog}
        language={language}
        onNewProject={() => {
          setCanvasConfig((prev) => ({ ...prev, id: generateId() }));
          setShowProjectDialog(false);
        }}
        onClose={() => {
          if (
            authChannel === 'browser' &&
            isAuthenticated &&
            storageMode === 'cloud' &&
            !hasSelectedDashboard
          )
            return;
          setShowProjectDialog(false);
        }}
        onProjectLoad={(project) => {
          const loadedTheme = validateCanvasTheme((project.canvas as any).theme);
          const backgroundState = deriveCanvasBackgroundState(project.canvas.background);
          const loadedBackground = backgroundState.background;
          const loadedPreviewAlignY =
            (project.canvas as any).previewAlignY === 'top' ? 'top' : 'center';

          setHasSelectedDashboard(true);
          try {
            localStorage.setItem(STORAGE_CONSTANTS.CURRENT_PROJECT_ID_KEY, project.meta.id);
          } catch {}
          store.getState().loadPage({
            id: project.meta.id,
            type: 'page' as const,
            version: project.meta.version,
            nodes: project.nodes,
            config: {
              mode: project.canvas.mode,
              width: project.canvas.width,
              height: project.canvas.height,
              theme: loadedTheme,
              themeOverrides: (project.canvas as any).themeOverrides,
              scaleMode: (project.canvas as any).scaleMode,
              previewAlignY: loadedPreviewAlignY,
              layerOrder: (project.canvas as any).layerOrder,
              layerGroups: (project.canvas as any).layerGroups,
              background: loadedBackground as any,
              padding: (project.canvas as any).padding ?? 0,
            },
          });
          if (project.canvas.mode === 'grid') {
            store.getState().setGridSettings?.({
              cols: project.canvas.gridCols ?? 24,
              rowHeight: project.canvas.gridRowHeight ?? 50,
              gap: project.canvas.gridGap ?? 10,
              compactVertical: true,
              minW: 1,
              minH: 1,
              showGridLines: project.canvas.gridEnabled ?? false,
              breakpoints: [],
              responsive: false,
            } as any);
          }
          try {
            store.temporal.getState().clear?.();
          } catch {}
          setCanvasConfig((prev) => ({
            ...prev,
            id: project.meta.id,
            name: project.meta.name,
            createdAt: project.meta.createdAt,
            mode: project.canvas.mode,
            width: project.canvas.width,
            height: project.canvas.height,
            theme: loadedTheme,
            themeOverrides: (project.canvas as any).themeOverrides,
            scaleMode: (project.canvas as any).scaleMode,
            previewAlignY: loadedPreviewAlignY,
            bgType: backgroundState.bgType,
            bgValue: backgroundState.bgValue,
            bgColor: backgroundState.bgColor,
            bgImage: backgroundState.bgImage,
            background: loadedBackground,
            gridCols: project.canvas.gridCols ?? prev.gridCols,
            gridRowHeight: project.canvas.gridRowHeight ?? prev.gridRowHeight,
            gridGap: project.canvas.gridGap ?? prev.gridGap,
            padding: (project.canvas as any).padding ?? prev.padding ?? 0,
            gridEnabled: project.canvas.gridEnabled ?? prev.gridEnabled,
            gridSize: project.canvas.gridSize ?? prev.gridSize,
            layerOrder: (project.canvas as any).layerOrder,
            layerGroups: (project.canvas as any).layerGroups,
            thumbnail: project.meta.thumbnail || '',
          }));
          if (project.variables && Array.isArray(project.variables)) {
            store.getState().setVariableDefinitions(project.variables);
            store.getState().initVariablesFromDefinitions(project.variables);
          }
          setShowProjectDialog(false);
        }}
      />
      <HelpDialog open={showHelpDialog} onOpenChange={setShowHelpDialog} />
      <LocalIconPickerHost />

      {projectId && (
        <ShareDashboardDialog
          dashboardId={projectId}
          open={showShareDialog}
          onOpenChange={setShowShareDialog}
        />
      )}
    </div>
  );
});

Editor.displayName = 'Editor';
export default Editor;
