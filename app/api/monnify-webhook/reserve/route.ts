import { NextRequest, NextResponse } from 'next/server';

async function getMonnifyToken(baseUrl: string, apiKey: string, secretKey: string) {
  const basic = Buffer.from(`${apiKey}:${secretKey}`).toString('base64');
  const res = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basic}`,
    },
    cache: 'no-store',
  });

  if (!res.ok) {
    throw new Error(`Monnify auth failed (${res.status})`);
  }

  const json = await res.json();
  const token = json?.responseBody?.accessToken;
  if (!token) {
    throw new Error('Missing Monnify accessToken');
  }
  return token as string;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      unitId,
      unitName,
      accountReference,
      customerName,
      customerEmail,
      block,
      flat,
      unitType = 'flat',
      monthlyRate = 2250,
    } = body;

    const apiKey = (process.env.MONNIFY_API_KEY || '').trim();
    const secretKey = (process.env.MONNIFY_SECRET_KEY || '').trim();
    const contractCode = (process.env.MONNIFY_CONTRACT_CODE || '').trim();
    const baseUrl = (process.env.MONNIFY_BASE_URL || 'https://api.monnify.com').trim();
    const supabaseUrl =
      process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://iapgvoyisrjgusktkojh.supabase.co';
    const supabaseKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

    if (!apiKey || !secretKey || !contractCode || !supabaseKey) {
      return NextResponse.json({ error: 'Missing Monnify or Supabase config' }, { status: 500 });
    }

    const cleanRef = String(
      accountReference || `UNITMATE_${unitId || unitName || Date.now()}`
    ).replace(/[^a-zA-Z0-9_-]/g, '_');

    const token = await getMonnifyToken(baseUrl, apiKey, secretKey);

    const reserveRes = await fetch(`${baseUrl}/api/v2/bank-transfer/reserved-accounts`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        accountReference: cleanRef,
        accountName: `UnitMate - ${unitName || unitId}`,
        currencyCode: 'NGN',
        contractCode,
        customerEmail: customerEmail || `${cleanRef.toLowerCase()}@unitmate.ng`,
        customerName: customerName || unitName || 'Action Unit Resident',
        getAllAvailableBanks: true,
      }),
      cache: 'no-store',
    });

    const reserveData = await reserveRes.json();
    if (!reserveRes.ok || !reserveData?.responseBody) {
      return NextResponse.json(
        { error: 'Failed to reserve Monnify account', details: reserveData },
        { status: 400 }
      );
    }

    const accounts = Array.isArray(reserveData.responseBody.accounts)
      ? reserveData.responseBody.accounts
      : [];
    const preferredAccount =
      accounts.find((a: any) => String(a.bankName || '').toLowerCase().includes('wema')) ||
      accounts[0] ||
      {};

    // Save reserved NUBAN to Supabase `flats` table (or `units` table if you use one)
    await fetch(`${supabaseUrl}/rest/v1/flats?on_conflict=monnify_account_reference`, {
      method: 'POST',
      headers: {
        apikey: supabaseKey,
        Authorization: `Bearer ${supabaseKey}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=representation',
      },
      body: JSON.stringify({
        block: block ?? null,
        flat: flat ?? null,
        unit_id: unitId || cleanRef,
        unit_name: unitName || unitId,
        unit_type: unitType,
        monthly_rate: monthlyRate,
        monnify_account_reference: cleanRef,
        monnify_account_number: preferredAccount.accountNumber || '',
        monnify_bank_name: preferredAccount.bankName || 'Wema Bank',
        monnify_accounts_json: accounts,
      }),
    });

    return NextResponse.json({
      success: true,
      accountReference: cleanRef,
      accountNumber: preferredAccount.accountNumber,
      bankName: preferredAccount.bankName,
      accounts,
    });
  } catch (err: any) {
    console.error('Reserve account error:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}
