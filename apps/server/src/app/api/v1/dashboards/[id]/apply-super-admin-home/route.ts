import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { getSessionUser } from '@/lib/auth-helpers';
import { DEFAULT_DASHBOARD_CONFIGS } from '@/constants/default-dashboards';

type Params = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, { params }: Params) {
  const user = await getSessionUser(request);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await params;
  const existing = await prisma.dashboard.findFirst({
    where: { id, project: { tenantId: user.tenantId } },
  });
  if (!existing) return NextResponse.json({ error: 'Dashboard not found' }, { status: 404 });

  const defaults = DEFAULT_DASHBOARD_CONFIGS.SUPER_ADMIN;
  const dashboard = await prisma.dashboard.update({
    where: { id },
    data: {
      canvasConfig: defaults.canvasConfig,
      nodes: defaults.nodes,
      dataSources: defaults.dataSources,
      variables: defaults.variables,
      version: { increment: 1 },
    },
  });
  return NextResponse.json({ id: dashboard.id, name: dashboard.name, version: dashboard.version });
}
