// Login check for the BHS Apps Script app (server to server only).
// Needs env APPSCRIPT_SECRET (same value as the Script Property in Apps Script).
import { NextResponse } from 'next/server';
import { createHash, timingSafeEqual } from 'crypto';
import { verifyUserCredentials } from '@/app/DataBase/Service/database_service';
import { getSupabaseAdmin } from '@/app/api/Supabase/supabaseAdmin';

export const dynamic = 'force-dynamic';

const digest = (v: string) => createHash('sha256').update(v).digest();

function reply(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request) {
  const secret = process.env.APPSCRIPT_SECRET || '';
  const given = request.headers.get('x-appscript-secret') || '';
  if (secret.length < 32 || !timingSafeEqual(digest(given), digest(secret))) {
    return reply({ success: false, error: 'Not allowed' }, 401);
  }

  const body = await request.json().catch(() => null);
  const result = await verifyUserCredentials(String(body?.name ?? '').trim(), String(body?.password ?? ''));
  if (!result.success || !result.user) return reply({ success: false, error: result.error });

  // same rule as the mobile app: an empty MOBILE_APPS column = every app
  const { data } = await getSupabaseAdmin().from('bhs_USERS').select('*').eq('ID', result.user.id).maybeSingle();
  const apps: unknown = (data as any)?.MOBILE_APPS;
  const counting = apps === null || apps === undefined || String(apps).toLowerCase().includes('inventory');

  return reply({ success: true, user: { id: String(result.user.id), name: String(result.user.name) }, apps: { inventory: counting } });
}
