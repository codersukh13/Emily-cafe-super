'use client';

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface UpiQrCardProps {
  upiVpa: string;
  branchName: string;
  amount: number;
  orderNumber: string;
}

export function UpiQrCard({ upiVpa, branchName, amount, orderNumber }: UpiQrCardProps) {
  const [qrDataUrl, setQrDataUrl] = useState('');

  useEffect(() => {
    if (!upiVpa || amount <= 0) {
      setQrDataUrl('');
      return;
    }
    const upiUri = `upi://pay?pa=${encodeURIComponent(upiVpa)}&pn=${encodeURIComponent(branchName)}&am=${amount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(`Order ${orderNumber}`)}`;
    let active = true;
    QRCode.toDataURL(upiUri, { width: 180, margin: 1 })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [upiVpa, branchName, amount, orderNumber]);

  if (!qrDataUrl) return null;

  return (
    <div className="flex flex-col items-center rounded-2xl border border-emerald-200 bg-emerald-50/60 p-3.5 text-center">
      <img src={qrDataUrl} alt={`UPI QR for ₹${amount.toFixed(2)}`} className="h-36 w-36 rounded-xl border border-white bg-white p-1 shadow-xs" />
      <p className="mt-2 text-xs font-bold text-emerald-950">Scan & Pay ₹{amount.toFixed(2)} via UPI</p>
      <p className="font-mono text-[10px] text-emerald-800">{upiVpa}</p>
    </div>
  );
}

