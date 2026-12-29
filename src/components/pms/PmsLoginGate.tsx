'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Lock, Eye, EyeOff, ShieldCheck, ArrowLeft } from 'lucide-react';
import { portalLogin } from '@/services/cloudSync';
import { PROPERTY_INFO } from '@/lib/pms/types';

interface Props {
  onSuccess: () => void;
}

export const PmsLoginGate: React.FC<Props> = ({ onSuccess }) => {
  const [passkey, setPasskey] = useState('');
  const [showPasskey, setShowPasskey] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passkey.trim()) {
      setError('Please enter the PMS front-desk passkey.');
      return;
    }
    setLoading(true);
    setError(null);
    const result = await portalLogin('pms', passkey.trim());
    setLoading(false);
    if (result.ok) {
      setPasskey('');
      onSuccess();
    } else {
      setError(result.error || 'Invalid PMS passkey. Access denied.');
    }
  };

  return (
    <div className="min-h-screen bg-[#0D111A] text-white flex flex-col items-center justify-center px-4 py-12 relative overflow-hidden">
      <div className="absolute -top-40 -right-40 w-[500px] h-[500px] rounded-full bg-[#D4AF37]/10 blur-3xl pointer-events-none" />
      <div className="absolute -bottom-40 -left-40 w-[500px] h-[500px] rounded-full bg-blue-600/10 blur-3xl pointer-events-none" />

      <div className="w-full max-w-md relative z-10">
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-[#D4AF37]/15 border border-[#D4AF37]/40 mb-4 shadow-lg">
            <Lock className="w-7 h-7 text-[#D4AF37]" />
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight uppercase">
            PS Elite <span className="text-[#D4AF37]">PMS Desk</span>
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Front Desk Property Management System · Tirupati
          </p>
        </div>

        <div className="bg-[#151B28] border border-white/10 rounded-3xl p-7 shadow-2xl">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-300 mb-2">
                PMS Front-Desk Passkey
              </label>
              <div className="relative">
                <input
                  type={showPasskey ? 'text' : 'password'}
                  autoFocus
                  placeholder="Enter PMS passkey..."
                  value={passkey}
                  onChange={(e) => setPasskey(e.target.value)}
                  className="w-full px-4 py-3 pr-11 rounded-xl bg-black/40 border border-white/15 text-white placeholder-slate-500 text-sm focus:outline-none focus:border-[#D4AF37]"
                />
                <button
                  type="button"
                  onClick={() => setShowPasskey((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                  aria-label="Toggle passkey visibility"
                >
                  {showPasskey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {error && (
                <p className="text-xs text-rose-400 mt-2 font-medium bg-rose-500/10 border border-rose-500/20 rounded-lg px-3 py-2">
                  {error}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#B8860B] text-black font-extrabold text-xs uppercase tracking-widest shadow-lg hover:opacity-95 disabled:opacity-60 transition-opacity"
            >
              {loading ? 'Verifying...' : 'Sign In to PMS Console'}
            </button>
          </form>

          <div className="mt-5 pt-4 border-t border-white/10 text-[11px] text-slate-400 space-y-2">
            <div className="flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-[#D4AF37] shrink-0 mt-0.5" />
              <span>
                Dedicated front-desk access controlled by <code className="text-slate-200">PMS_PASSKEY</code>. Existing Admin &amp; Owner sessions also have access.
              </span>
            </div>
            <div className="flex items-center justify-between pt-2">
              <Link
                href="/admin"
                className="inline-flex items-center gap-1 text-slate-300 hover:text-[#D4AF37] font-semibold"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Admin Portal</span>
              </Link>
              <Link href="/" className="text-slate-400 hover:text-white">
                Customer Site
              </Link>
            </div>
          </div>
        </div>

        <p className="text-center text-[10px] text-slate-500 mt-5">
          {PROPERTY_INFO.fullAddress} · GSTIN {PROPERTY_INFO.gstin}
        </p>
      </div>
    </div>
  );
};
