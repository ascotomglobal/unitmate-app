'use client';

import React, { useState } from 'react';

export default function ReserveShopsPage() {
  const [logs, setLogs] = useState<string[]>([]);
  const [running, setRunning] = useState(false);

  const runReservation = async () => {
    setRunning(true);
    setLogs([]);

    for (let i = 1; i <= 7; i++) {
      const shopName = `Shop ${i}`;
      try {
        const res = await fetch('/api/monnify/reserve', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ block: 'Commercial', flat: shopName }),
        });
        const text = await res.text();
        setLogs((prev) => [...prev, `${shopName} (${res.status}): ${text}`]);
      } catch (err: any) {
        setLogs((prev) => [...prev, `${shopName} ERROR: ${err.message}`]);
      }
    }

    setRunning(false);
  };

  return (
    <div style={{ padding: 20, fontFamily: 'system-ui, sans-serif', background: '#0B132B', color: '#fff', minHeight: '100vh' }}>
      <h2 style={{ marginBottom: 12 }}>Reserve Monnify Accounts (Shop 1 – Shop 7)</h2>
      <button
        onClick={runReservation}
        disabled={running}
        style={{
          padding: '12px 18px',
          background: '#10B981',
          color: '#064E3B',
          fontWeight: 700,
          borderRadius: 8,
          border: 'none',
          cursor: 'pointer',
          marginBottom: 16,
        }}
      >
        {running ? 'Reserving Shops 1–7...' : 'Run Reservation for Shop 1–7'}
      </button>
      <pre style={{ background: '#111827', padding: 12, borderRadius: 8, whiteSpace: 'pre-wrap', fontSize: 12 }}>
        {logs.length > 0 ? logs.join('\n\n') : 'Tap the button above after deployment is Ready.'}
      </pre>
    </div>
  );
}
