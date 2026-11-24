'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Coffee, LoaderCircle, MapPin, ShieldAlert } from 'lucide-react';
import { api, getErrorMessage } from '../../src/api/client';

export default function BranchDetailsPage() {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!localStorage.getItem('active_restaurant_id')) router.replace('/register-restaurant');
  }, [router]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError('');

    try {
      const restaurantId = localStorage.getItem('active_restaurant_id');
      if (!restaurantId) {
        router.replace('/register-restaurant');
        return;
      }
      const { data: branch } = await api.post<{ id: string }>('/org/branches', {
        restaurantId,
        code,
        name,
        address: address || undefined,
      });
      localStorage.setItem('active_branch_id', branch.id);
      router.push('/dashboard');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#FAF7F2] p-6 text-[#1F1A17]">
      <section className="w-full max-w-lg rounded-3xl border border-[#E7E2DA] bg-white p-8 shadow-xl sm:p-10">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-2xl bg-[#C26D3A] text-white shadow-xs">
            <Coffee size={20} />
          </div>
          <div>
            <h2 className="text-lg font-bold text-[#1F1A17]">Emily Cafe</h2>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#C26D3A]">Step 2 of 2: First Branch</p>
          </div>
        </div>

        <h1 className="mt-6 text-2xl font-bold tracking-tight text-[#1F1A17]">Add your first branch location</h1>
        <p className="mt-1 text-xs text-[#78716C]">
          Each branch has its own POS counter, kitchen queue, tables, and stock ledger.
        </p>

        {error && (
          <div role="alert" className="mt-4 flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50/90 p-3.5 text-xs text-rose-800">
            <ShieldAlert size={16} className="shrink-0 text-rose-600 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#1F1A17]">Branch Name</label>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. Downtown Flagship, Central Mall"
              className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] px-3.5 py-2.5 text-xs font-medium text-[#1F1A17] outline-none transition placeholder:text-[#A8A29E] focus:border-[#C26D3A] focus:bg-white"
              required
              minLength={2}
              maxLength={160}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#1F1A17]">Branch Code</label>
            <input
              value={code}
              onChange={(event) => setCode(event.target.value.toUpperCase())}
              placeholder="e.g. DT01, CM02"
              className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] px-3.5 py-2.5 text-xs font-mono font-bold text-[#1F1A17] outline-none transition placeholder:text-[#A8A29E] focus:border-[#C26D3A] focus:bg-white"
              required
              minLength={2}
              maxLength={40}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#1F1A17]">
              Street Address <span className="font-normal text-[#78716C]">(optional)</span>
            </label>
            <input
              value={address}
              onChange={(event) => setAddress(event.target.value)}
              placeholder="123 Market Street, Suite 4B"
              className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#E7E2DA] bg-[#FAF7F2] px-3.5 py-2.5 text-xs font-medium text-[#1F1A17] outline-none transition placeholder:text-[#A8A29E] focus:border-[#C26D3A] focus:bg-white"
            />
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={loading}
              className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#C26D3A] px-4 py-3 text-xs font-bold text-white shadow-md transition hover:bg-[#b05f2f] disabled:cursor-not-allowed disabled:opacity-50 active:scale-98"
            >
              {loading ? (
                <>
                  <LoaderCircle size={16} className="animate-spin" /> Saving branch...
                </>
              ) : (
                'Launch Cafe Dashboard →'
              )}
            </button>
          </div>
        </form>
      </section>
    </main>
  );
}
