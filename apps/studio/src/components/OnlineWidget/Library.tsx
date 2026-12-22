import React, { lazy, Suspense, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Box, Plus, Pencil, Layers, Copy, Sparkles } from 'lucide-react';
import { useAuth } from '@/lib/auth/AuthContext';
import type { OnlineWidgetRecord, LibraryRecord, NodeSchemaType } from '@thingsvis/schema';
import { listWidgets } from './libraryStore';
import { snippet } from './model';

import type { Draft } from './Inspector';
import type { PresetDraft } from './PresetEditor';
import { isSource, duplicate, editableCopy } from './reuse';

const showBoardGenerator = false;
const Board = lazy(() => import('./BoardEditor'));
const Preset = lazy(() => import('./PresetEditor'));
const Editor = lazy(() => import('./OnlineEditor'));
export function useWidgetLibrary(
  selection: NodeSchemaType[],
  insert: (nodes: NodeSchemaType[]) => void,
) {
  const { isAuthenticated, isLoading, user } = useAuth();
  const [items, setItems] = useState<LibraryRecord[]>([]);
  const [seed, setSeed] = useState<Draft>();
  const [board, setBoard] = useState(false);
  const [preset, setPreset] = useState<PresetDraft>();
  const [editing, setEditing] = useState<OnlineWidgetRecord | null | undefined>();
  const [error, setError] = useState('');
  function close() {
    setEditing(undefined);
    setSeed(undefined);
    setBoard(false);
    setPreset(undefined);
  }
  function save(item: LibraryRecord) {
    setError('');
    setItems((prev) => [item, ...prev.filter((r) => r.widgetId !== item.widgetId)]);
  }
  function open(item: LibraryRecord, copy = false) {
    if (isSource(item)) {
      if (copy) setSeed(duplicate(item));
      setEditing(copy ? null : item);
    } else if ('nodes' in item.definition) {
      setPreset({
        item: copy ? undefined : item,
        name: item.definition.name.slice(0, 60) + (copy ? ' 副本' : ''),
        nodes: item.definition.nodes,
      });
    }
  }
  function fromCanvas() {
    const first = selection[0];
    if (!first) return;
    const draft = selection.length === 1 ? editableCopy(first) : null;
    if (draft) {
      setSeed(draft);
      setEditing(null);
      return;
    }
    setPreset({
      nodes: selection,
      name: selection.length > 1 ? '组合组件' : (first.name || first.type).slice(0, 59) + ' 副本',
    });
  }
  useEffect(() => {
    let live = true;
    setItems([]);
    setError('');
    close();
    if (!isLoading)
      listWidgets(isAuthenticated)
        .then((rows) => {
          if (live) setItems(rows);
        })
        .catch((e) => {
          if (live) setError(e.message);
        });
    return () => {
      live = false;
    };
  }, [isAuthenticated, isLoading, user?.id, user?.tenantId]);
  return {
    matches: (q: string) =>
      items.filter((r) => r.definition.name.toLowerCase().includes(q.trim().toLowerCase())),
    error,
    button: (
      <button
        type="button"
        className="grid h-8 w-8 shrink-0 place-items-center rounded-md border border-border text-muted-foreground hover:bg-accent hover:text-primary"
        title="新建组件"
        aria-label="新建组件"
        disabled={isLoading}
        onClick={() => setEditing(null)}
      >
        <Plus size={16} />
      </button>
    ),
    open,
    actions: (showBoardGenerator || selection.length > 0) && (
      <div className="mb-2 flex flex-wrap gap-1 text-xs">
        {showBoardGenerator && (
          <button
            type="button"
            className="flex flex-1 items-center justify-center gap-1 rounded-md bg-primary/10 py-2 text-primary hover:bg-primary/15"
            onClick={() => setBoard(true)}
          >
            <Sparkles size={14} />
            生成看板
          </button>
        )}
        {!!selection.length && (
          <button
            type="button"
            className="flex flex-1 items-center justify-center gap-1 rounded-md bg-accent py-2 hover:text-primary"
            onClick={fromCanvas}
          >
            <Copy size={14} />
            {selection.length > 1 ? '保存组合' : '复制并编辑'}
          </button>
        )}
      </div>
    ),
    editor:
      (editing !== undefined || board || preset) &&
      createPortal(
        <Suspense
          fallback={
            <div className="fixed inset-0 z-[1500] grid place-items-center bg-background">
              加载组件编辑器…
            </div>
          }
        >
          {board ? (
            <Board cloud={isAuthenticated} onClose={close} insert={insert} />
          ) : preset ? (
            <Preset cloud={isAuthenticated} onClose={close} onSave={save} draft={preset} />
          ) : (
            <Editor
              seed={seed}
              initial={editing ?? null}
              cloud={isAuthenticated}
              onClose={close}
              onSave={save}
            />
          )}
        </Suspense>,
        document.body,
      ),
  };
}

export function WidgetLibrary({
  library,
  search,
}: {
  library: ReturnType<typeof useWidgetLibrary>;
  search: string;
}) {
  const items = library.matches(search);
  return (
    <>
      {library.editor}
      {library.actions}
      {library.error && (
        <p className="p-1 text-xs text-destructive">自定义组件 · {library.error}</p>
      )}
      {!!items.length && (
        <section className="mb-2 border-b border-border pb-2">
          <div className="mb-1 text-sm font-semibold">自定义</div>
          {items.map((r) => (
            <div key={r.widgetId} className="flex items-center rounded-md hover:bg-accent">
              <button
                type="button"
                className="flex min-w-0 flex-1 cursor-grab items-center gap-2 py-2 pl-1 text-xs"
                title="拖入画布，或点击编辑"
                draggable
                onClick={() => library.open(r)}
                onDragStart={(e) => {
                  const data = JSON.stringify(
                    isSource(r)
                      ? snippet(r)
                      : { kind: 'thingsvis-preset-schema', schema: r.definition },
                  );
                  e.dataTransfer.setData('application/thingsvis-widget-snippet', data);
                  e.dataTransfer.setData('text/plain', data);
                  e.dataTransfer.effectAllowed = 'copy';
                }}
              >
                {isSource(r) ? (
                  <Box size={15} className="shrink-0 text-primary" />
                ) : (
                  <Layers size={15} className="shrink-0 text-primary" />
                )}
                <span className="truncate">{r.definition.name}</span>
                <span className="text-muted-foreground">v{r.version}</span>
              </button>
              <button
                title="创建副本"
                type="button"
                className="p-1 text-muted-foreground hover:text-primary"
                onClick={() => library.open(r, true)}
              >
                <Copy size={13} />
              </button>
              <button
                title="编辑组件"
                type="button"
                className="p-2 text-muted-foreground"
                onClick={() => library.open(r)}
              >
                <Pencil size={13} />
              </button>
            </div>
          ))}
        </section>
      )}
    </>
  );
}
