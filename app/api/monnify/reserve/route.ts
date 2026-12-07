import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const MONNIFY_API_KEY = process.env.MONNIFY_API_KEY!;
const MONNIFY_SECRET_KEY = process.env.MONNIFY_SECRET_KEY!;
const MONNIFY_CONTRACT_CODE = process.env.MONNIFY_CONTRACT_CODE!;
const MONNIFY_BASE_URL =
  process.env.NEXT_PUBLIC_MONNIFY_TEST_MODE === 'true'
    ? 'https://sandbox.monnify.com'
    : 'https://api.monnify.com';

export async function POST(req: Request) {
  try {
    const { block, flat } = await req.json();
    if (!block || !flat) {
      return NextResponse.json({ error: 'block and flat are required' }, { status: 400 });
    }

    const supabase = createClient(supabaseUrl, supabaseKey);

    // 1. Authenticate with Monnify
    const authHeader = Buffer.from(`${MONNIFY_API_KEY}:${MONNIFY_SECRET_KEY}`).toString('base64');
    const loginRes = await fetch(`${MONNIFY_BASE_URL}/api/v1/auth/login`, {
      method: 'POST',
      headers: { Authorization: `Basic ${authHeader}` },
    });
    const loginData = await loginRes.json();
    const token = loginData?.responseBody?.accessToken;
    if (!token) {
      return NextResponse.json({ error: 'Monnify auth failed', details: loginData }, { status: 500 });
    }

    // 2. Reserve Virtual Account
    const accountReference = `UM_${block}_${flat}`.replace(/[^a-zA-Z0-9_-]/g, '_');
    const accountName = `UnitMate - ${block} ${flat}`;

    const reserveRes = await fetch(`${MONNIFY_BASE_URL}/api/v2/bank-transfer/reserved-accounts`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        accountReference,
        accountName,
        currencyCode: 'NGN',
        contractCode: MONNIFY_CONTRACT_CODE,
        customerEmail: `${accountReference.toLowerCase()}@unitmate.ng`,
        customerName: accountName,
        getAllAvailableBanks: false,
        preferredBanks: ['035'], // Wema Bank
      }),
    });

    const reserveData = await reserveRes.json();
    const accountInfo = reserveData?.responseBody?.accounts?.[0];

    if (!accountInfo?.accountNumber) {
      return NextResponse.json({ error: 'Failed to reserve account', details: reserveData }, { status: 500 });
    }

    // 3. Save to Supabase
    const { error: dbError } = await supabase
      .from('flats')
      .update({
        monnify_account_number: accountInfo.accountNumber,
        monnify_bank_name: accountInfo.bankName || 'Wema Bank',
      })
      .eq('block', block)
      .eq('flat', flat);

    if (dbError) {
      return NextResponse.json({ error: dbError.message }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      block,
      flat,
      accountNumber: accountInfo.accountNumber,
      bankName: accountInfo.bankName,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}
