import { createHash } from 'node:crypto';
import {
  DEFAULT_DASHBOARD_CONFIGS,
  type DefaultDashboardRole,
} from '@/constants/default-dashboards';

// Fingerprints of the exact serialized templates shipped with previous releases.
// A renamed/edited dashboard, even one with a matching version, must stay untouched.
const previousHomes = [
  {
    role: 'SUPER_ADMIN',
    version: 99,
    fingerprint: '3dcc51bba52a6db7bf26763bcaed8dfc226461ca19793cf88029dc454cd18405',
  },
  {
    role: 'TENANT_ADMIN',
    version: 539,
    fingerprint: 'fe953a4bf9b0cdbbdb19be23fd89b283f74976fa78b9fdbc5f3b912cf58fe179',
  },
  {
    role: 'SUPER_ADMIN',
    version: 100,
    fingerprint: '87964d8e2f808a8997dd49f19762c5bb309c571664723303c221be8ee8f712f7',
  },
  {
    role: 'TENANT_ADMIN',
    version: 540,
    fingerprint: 'bb16d4313f3e59afada9bc1f2afc1f3dbfe4c0649cf5f8995deb2b7baad3cb10',
  },
] satisfies Array<{ role: DefaultDashboardRole; version: number; fingerprint: string }>;

interface StoredDashboard {
  name: string;
  homeFlag: boolean;
  version: number;
  canvasConfig: string;
  nodes: string;
  dataSources: string;
  variables: string;
}

/** Resolve on read so the homepage and editor agree without writing on login.
 * The original id, revision and ownership are retained for normal versioned saves.
 */
export function resolveHomeTemplate<T extends StoredDashboard>(dashboard: T): T {
  if (!dashboard.homeFlag) return dashboard;
  const previous = previousHomes.find(
    ({ role, version }) =>
      version === dashboard.version &&
      DEFAULT_DASHBOARD_CONFIGS[role].dashboardName === dashboard.name,
  );
  if (!previous) return dashboard;

  const { canvasConfig, nodes, dataSources, variables } = dashboard;
  const fingerprint = createHash('sha256')
    .update(JSON.stringify([canvasConfig, nodes, dataSources, variables]))
    .digest('hex');
  if (fingerprint !== previous.fingerprint) return dashboard;
  const next = DEFAULT_DASHBOARD_CONFIGS[previous.role];
  return {
    ...dashboard,
    canvasConfig: next.canvasConfig,
    nodes: next.nodes,
    dataSources: next.dataSources,
    variables: next.variables,
  };
}
