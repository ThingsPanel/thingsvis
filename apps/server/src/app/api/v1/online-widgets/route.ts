import { NextRequest, NextResponse } from 'next/server';
import { LibrarySaveSchema } from '@thingsvis/schema';
import { getSessionUser } from '@/lib/auth-helpers';
import { prisma } from '@/lib/db';
import type { Prisma } from '@prisma/client';

const select = {
  widgetId: true,
  version: true,
  createdAt: true,
  definition: true,
  bindings: true,
} as const;
const conflict = () =>
  NextResponse.json({ error: '组件已在其他窗口更新，请重新打开后再保存。' }, { status: 409 });

export async function GET(request: NextRequest) {
  const user = await getSessionUser(request);
  if (!user?.tenantId || !user.id) return NextResponse.json({ error: '请先登录' }, { status: 401 });
  const widgetId = request.nextUrl.searchParams.get('widgetId');
  const items = await prisma.onlineWidgetVersion.findMany({
    where: { tenantId: user.tenantId, ownerId: user.id, ...(widgetId ? { widgetId } : {}) },
    select,
    orderBy: { version: 'desc' },
    ...(widgetId ? {} : { distinct: ['widgetId'] }),
  });
  return NextResponse.json({ data: items }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function POST(request: NextRequest) {
  const user = await getSessionUser(request);
  if (!user?.tenantId || !user.id) return NextResponse.json({ error: '请先登录' }, { status: 401 });
  const parsed = LibrarySaveSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: '组件或绑定格式有误' }, { status: 400 });
  const { baseVersion, widgetId, definition, bindings } = parsed.data;
  const scope = { tenantId: user.tenantId, ownerId: user.id, widgetId };
  const last = await prisma.onlineWidgetVersion.findFirst({
    where: scope,
    orderBy: { version: 'desc' },
    select: { version: true },
  });
  if ((last?.version ?? 0) !== baseVersion) return conflict();
  try {
    const item = await prisma.onlineWidgetVersion.create({
      data: {
        ...scope,
        definition: definition as Prisma.InputJsonValue,
        bindings,
        version: baseVersion + 1,
      },
      select,
    });
    return NextResponse.json({ data: item }, { status: 201 });
  } catch (error) {
    if ((error as { code?: string }).code === 'P2002') return conflict();
    throw error;
  }
}
