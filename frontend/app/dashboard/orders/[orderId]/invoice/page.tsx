'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, CheckCircle2, Clock, LoaderCircle, MessageCircle, Printer } from 'lucide-react';
import { useAuth } from '../../../../../src/auth/AuthContext';
import { api, getErrorMessage } from '../../../../../src/api/client';
import { UpiQrCard } from '../../../../../src/components/UpiQrCard';

type InvoiceData = {
  restaurant: {
    id: string;
    name: string;
    address: string | null;
  };
  branch: {
    id: string;
    name: string;
    code: string;
    address: string | null;
    upiVpa?: string | null;
  };
  order: {
    id: string;
    orderNumber: string;
    invoiceNumber: string | null;
    tokenNumber?: number | null;
    orderType: string;
    status: string;
    paymentStatus: string;
    subtotal: number;
    taxTotal: number;
    discountTotal: number;
    serviceCharge: number;
    roundOff: number;
    grandTotal: number;
    totalPaid: number;
    balanceDue: number;
    notes: string | null;
    customerName: string | null;
    customerPhone: string | null;
    deliveryAddress: string | null;
    createdByName: string | null;
    createdAt: string;
  };
  table: {
    id: string;
    tableNumber: string;
    areaName: string;
  } | null;
  items: Array<{
    id: string;
    name: string;
    unitPrice: number;
    quantity: number;
    lineTotal: number;
    instructions: string | null;
    customizations: Array<{ name: string; type: string; priceDelta: number }>;
  }>;
  taxes: Array<{
    id: string;
    name: string;
    rate: number;
    amount: number;
  }>;
  discounts: Array<{
    id: string;
    type: string;
    value: number;
    amount: number;
    reason: string | null;
    appliedBy: string | null;
  }>;
  payments: Array<{
    id: string;
    method: string;
    amount: number;
    status: string;
    providerRef: string | null;
    paidAt: string;
    recordedBy: string | null;
  }>;
};

const money = (value: number | string) => '₹' + Number(value).toFixed(2);

export default function InvoicePage() {
  const params = useParams();
  const router = useRouter();
  const orderId = params.orderId as string;
  const { user, loading: authLoading } = useAuth();
  const [invoice, setInvoice] = useState<InvoiceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [printMode, setPrintMode] = useState<'A4' | '80mm' | '58mm'>('A4');

  useEffect(() => {
    if (!authLoading && !user) router.replace('/login');
  }, [authLoading, user, router]);

  useEffect(() => {
    if (authLoading || !user || !orderId) return;
    let active = true;
    setLoading(true);
    setError('');

    api.get<InvoiceData>(`/orders/${encodeURIComponent(orderId)}/invoice`)
      .then(({ data }) => {
        if (active) setInvoice(data);
      })
      .catch((err) => {
        if (active) setError(getErrorMessage(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => { active = false; };
  }, [authLoading, user, orderId]);

  if (authLoading || loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#faf7f2] text-sm text-[#817a74]">
        <LoaderCircle className="mr-2 animate-spin" size={18} /> Loading tax invoice...
      </main>
    );
  }

  if (error || !invoice) {
    return (
      <main className="min-h-screen bg-[#faf7f2] px-6 py-12 text-[#302a26]">
        <div className="mx-auto max-w-xl rounded-2xl border border-red-200 bg-white p-8 text-center shadow-sm">
          <p className="text-sm font-semibold text-red-700">{error || 'Invoice not found'}</p>
          <div className="mt-6 flex justify-center gap-3">
            <button
              type="button"
              onClick={() => router.back()}
              className="rounded-xl border border-[#e8e2da] px-4 py-2 text-sm font-medium hover:bg-[#faf7f2]"
            >
              Go Back
            </button>
            <Link
              href="/dashboard/pos"
              className="rounded-xl bg-[#2563eb] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1d4ed8]"
            >
              Back to POS
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const { restaurant, branch, order, table, items, taxes, discounts, payments } = invoice;
  const isPaid = order.paymentStatus === 'PAID';

  return (
    <main className="min-h-screen bg-[#faf7f2] px-4 py-8 text-[#1f1b18] sm:px-6 print:bg-white print:p-0">
      <style jsx global>{`
        @media print {
          @page {
            size: ${printMode === 'A4' ? 'A4 portrait' : `${printMode} auto`};
            margin: ${printMode === 'A4' ? '12mm' : '2mm'};
          }
          body {
            background: #ffffff !important;
          }
        }
      `}</style>
      {/* Action Bar (hidden on print) */}
      <div className="mx-auto mb-6 flex max-w-3xl flex-wrap items-center justify-between gap-3 print:hidden">
        <button
          type="button"
          onClick={() => router.back()}
          className="inline-flex items-center gap-2 text-sm text-[#817a74] hover:text-[#2563eb]"
        >
          <ArrowLeft size={16} /> Back
        </button>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-[#e8e2da] bg-white p-1">
            {(['80mm', '58mm', 'A4'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setPrintMode(mode)}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                  printMode === mode
                    ? 'bg-[#1f1b18] text-white'
                    : 'text-[#6b625b] hover:bg-[#faf7f2]'
                }`}
              >
                {mode === 'A4' ? 'A4 GST' : `Thermal ${mode}`}
              </button>
            ))}
          </div>
          <Link
            href="/dashboard/pos"
            className="rounded-xl border border-[#e8e2da] bg-white px-4 py-2 text-sm font-medium text-[#514942] hover:bg-[#fcfaf7]"
          >
            New Order
          </Link>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-xl bg-[#2563eb] px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-[#1d4ed8]"
          >
            <Printer size={16} /> Print / Save PDF
          </button>
        </div>
      </div>

      {/* Invoice Card */}
      <article
        className={`mx-auto rounded-2xl border border-[#e2dcd5] bg-white shadow-sm print:mx-0 print:max-w-none print:border-none print:p-0 print:shadow-none ${
          printMode === '58mm'
            ? 'max-w-[240px] p-3 text-[11px] leading-snug'
            : printMode === '80mm'
              ? 'max-w-[320px] p-4 text-xs leading-snug'
              : 'max-w-3xl p-8 sm:p-12'
        }`}
      >
        {/* Header */}
        <header className="border-b border-[#eee8df] pb-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-[#1f1b18] sm:text-3xl">{restaurant.name}</h1>
              <p className="mt-1 text-sm font-medium text-[#6b625b]">{branch.name} ({branch.code})</p>
              {branch.address && <p className="mt-0.5 text-xs text-[#8c827a]">{branch.address}</p>}
            </div>
            <div className="text-right">
              <span className="inline-block rounded-md bg-[#eff6ff] px-3 py-1 text-xs font-bold uppercase tracking-wider text-[#1e40af]">
                Tax Invoice
              </span>
              <p className="mt-2 font-mono text-sm font-semibold text-[#1f1b18]">
                {order.invoiceNumber ? order.invoiceNumber : `ORDER: ${order.orderNumber}`}
              </p>
              <p className="mt-0.5 text-xs text-[#8c827a]">
                {new Date(order.createdAt).toLocaleString('en-IN', {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </p>
            </div>
          </div>
        </header>

        {/* Order & Customer Metadata */}
        <section className="my-6 grid grid-cols-2 gap-4 text-xs sm:grid-cols-4">
          <div className="rounded-xl bg-[#faf7f2] p-3">
            <span className="text-[#8c827a]">Order Type</span>
            <p className="mt-1 font-semibold text-[#1f1b18]">{order.orderType.replace('_', ' ')}</p>
          </div>
          <div className="rounded-xl bg-[#faf7f2] p-3">
            <span className="text-[#8c827a]">Table / Seating</span>
            <p className="mt-1 font-semibold text-[#1f1b18]">{table ? `${table.tableNumber} (${table.areaName})` : 'N/A'}</p>
          </div>
          <div className="rounded-xl bg-[#faf7f2] p-3">
            <span className="text-[#8c827a]">Payment Status</span>
            <p className="mt-1 flex items-center gap-1 font-semibold">
              {isPaid ? (
                <span className="inline-flex items-center gap-1 text-emerald-700">
                  <CheckCircle2 size={13} /> PAID
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-amber-700">
                  <Clock size={13} /> {order.paymentStatus}
                </span>
              )}
            </p>
          </div>
          <div className="rounded-xl bg-[#faf7f2] p-3">
            <span className="text-[#8c827a]">Billed By</span>
            <p className="mt-1 font-semibold text-[#1f1b18]">{order.createdByName || 'Staff'}</p>
          </div>
        </section>

        {/* Customer details for Takeaway / Delivery if present */}
        {(order.customerName || order.customerPhone || order.deliveryAddress) && (
          <section className="mb-6 rounded-xl border border-[#eee8df] bg-[#fffdfa] p-4 text-xs">
            <p className="font-semibold text-[#6b625b]">Customer & Delivery Details</p>
            <div className="mt-1.5 flex flex-wrap gap-x-6 gap-y-1 text-[#332e29]">
              {order.customerName && <span><strong>Name:</strong> {order.customerName}</span>}
              {order.customerPhone && <span><strong>Phone:</strong> {order.customerPhone}</span>}
              {order.deliveryAddress && <span><strong>Address:</strong> {order.deliveryAddress}</span>}
            </div>
          </section>
        )}

        {/* Items Table */}
        <section className="my-6">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b-2 border-[#1f1b18] pb-2 text-xs font-semibold uppercase text-[#6b625b]">
                <th className="py-2">Item Description</th>
                <th className="py-2 text-right">Rate</th>
                <th className="py-2 text-center">Qty</th>
                <th className="py-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eee8df]">
              {items.map((item) => (
                <tr key={item.id} className="align-top">
                  <td className="py-3">
                    <p className="font-medium text-[#1f1b18]">{item.name}</p>
                    {item.customizations.length > 0 && (
                      <p className="mt-0.5 text-xs text-[#8c827a]">
                        {item.customizations.map((c) => `${c.name} (${c.priceDelta >= 0 ? '+' : ''}${money(c.priceDelta)})`).join(', ')}
                      </p>
                    )}
                    {item.instructions && (
                      <p className="mt-0.5 text-xs italic text-[#2563eb]">
                        Note: {item.instructions}
                      </p>
                    )}
                  </td>
                  <td className="py-3 text-right font-mono text-xs">{money(item.unitPrice)}</td>
                  <td className="py-3 text-center font-mono text-xs">{item.quantity}</td>
                  <td className="py-3 text-right font-mono font-medium">{money(item.lineTotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {/* Calculation & Tax Summary */}
        <section className="border-t border-[#eee8df] pt-4">
          <div className="flex flex-col items-end">
            <div className="w-full max-w-xs space-y-2 text-xs">
              <div className="flex justify-between text-[#6b625b]">
                <span>Item Subtotal</span>
                <span className="font-mono font-medium text-[#1f1b18]">{money(order.subtotal)}</span>
              </div>

              {order.discountTotal > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>
                    Discount {discounts[0]?.reason ? `(${discounts[0].reason})` : ''}
                  </span>
                  <span className="font-mono font-medium">-{money(order.discountTotal)}</span>
                </div>
              )}

              {taxes.map((tax) => (
                <div key={tax.id} className="flex justify-between text-[#6b625b]">
                  <span>{tax.name} ({tax.rate}%)</span>
                  <span className="font-mono font-medium text-[#1f1b18]">{money(tax.amount)}</span>
                </div>
              ))}

              {order.serviceCharge > 0 && (
                <div className="flex justify-between text-[#6b625b]">
                  <span>Service Charge</span>
                  <span className="font-mono font-medium text-[#1f1b18]">{money(order.serviceCharge)}</span>
                </div>
              )}

              {Math.abs(order.roundOff) > 0 && (
                <div className="flex justify-between text-[#8c827a]">
                  <span>Round Off</span>
                  <span className="font-mono">
                    {order.roundOff > 0 ? `+${money(order.roundOff)}` : `-${money(Math.abs(order.roundOff))}`}
                  </span>
                </div>
              )}

              <div className="flex justify-between border-t-2 border-[#1f1b18] pt-2 text-base font-bold text-[#1f1b18]">
                <span>Grand Total</span>
                <span className="font-mono">{money(order.grandTotal)}</span>
              </div>
            </div>
          </div>
        </section>

        {/* Payment History */}
        <section className="mt-8 border-t border-[#eee8df] pt-6">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#6b625b]">Payment Details</h2>
          {payments.length === 0 ? (
            <p className="mt-2 text-xs italic text-amber-700">Payment pending ({money(order.grandTotal)} balance due)</p>
          ) : (
            <div className="mt-3 overflow-hidden rounded-xl border border-[#eee8df]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#faf7f2] font-semibold text-[#6b625b]">
                  <tr>
                    <th className="px-3 py-2">Mode</th>
                    <th className="px-3 py-2">Ref / Note</th>
                    <th className="px-3 py-2 text-right">Amount</th>
                    <th className="px-3 py-2 text-center">Status</th>
                    <th className="px-3 py-2 text-right">Date & Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eee8df]">
                  {payments.map((p) => (
                    <tr key={p.id}>
                      <td className="px-3 py-2 font-semibold text-[#1f1b18]">{p.method}</td>
                      <td className="px-3 py-2 text-[#8c827a]">{p.providerRef || '—'}</td>
                      <td className={`px-3 py-2 text-right font-mono font-semibold ${p.amount < 0 ? 'text-red-600' : 'text-[#1f1b18]'}`}>
                        {money(p.amount)}
                      </td>
                      <td className="px-3 py-2 text-center">
                        <span className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          p.status === 'COMPLETED' ? 'bg-emerald-50 text-emerald-700' :
                          p.status === 'REFUNDED' ? 'bg-red-50 text-red-700' : 'bg-stone-100 text-stone-700'
                        }`}>
                          {p.status}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right text-[#8c827a]">
                        {new Date(p.paidAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center justify-between gap-4 text-xs font-semibold">
            <div className="flex gap-6">
              <span>Total Paid: <strong className="font-mono text-emerald-700">{money(order.totalPaid)}</strong></span>
              {order.balanceDue > 0 && (
                <span>Balance Due: <strong className="font-mono text-red-600">{money(order.balanceDue)}</strong></span>
              )}
            </div>
            <a
              href={`https://wa.me/${order.customerPhone ? order.customerPhone.replace(/\D/g, '') : ''}?text=${encodeURIComponent(
                `Hello${order.customerName ? ` ${order.customerName}` : ''}, thank you for visiting ${restaurant.name} (${branch.name})! Order #${order.orderNumber}${order.tokenNumber ? ` | Token #${order.tokenNumber}` : ''} | Total: ₹${order.grandTotal.toFixed(2)} | Status: ${order.paymentStatus}.`,
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="print:hidden inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs hover:bg-emerald-700"
            >
              <MessageCircle size={14} /> Share E-Bill on WhatsApp
            </a>
          </div>

          {branch.upiVpa && order.balanceDue > 0 && (
            <div className="mt-5 flex justify-center">
              <UpiQrCard
                upiVpa={branch.upiVpa}
                branchName={branch.name}
                amount={order.balanceDue}
                orderNumber={order.orderNumber}
              />
            </div>
          )}
        </section>

        {/* Footer */}
        <footer className="mt-10 border-t border-[#eee8df] pt-6 text-center text-xs text-[#8c827a]">
          <p className="font-medium text-[#514942]">Thank you for dining at {restaurant.name}!</p>
          <p className="mt-1">Computer-generated tax invoice. No signature required.</p>
        </footer>
      </article>
    </main>
  );
}

