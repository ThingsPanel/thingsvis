import { createRuntimeServices } from '@thingsvis/kernel';
import { ThingsPanelRESTAdapter } from './embedded/providers/thingspanel.rest';

export const runtime = createRuntimeServices();
export const store = runtime.store;
export const dataSourceManager = runtime.dataSourceManager;
dataSourceManager.registerAdapterType('REST', ThingsPanelRESTAdapter);
export const loader = runtime.loader;
export const eventBus = runtime.eventBus;
export const subscribeToPatches = runtime.subscribeToPatches;

// Frozen to guarantee a stable reference across HMR cycles.
// GridNodeItem uses this in useEffect deps — an unstable ref causes
// repeated unmount/remount and breaks baseStyle application.
export const actionRuntime: { dataSourceManager: typeof dataSourceManager } = Object.freeze({
  dataSourceManager,
});
