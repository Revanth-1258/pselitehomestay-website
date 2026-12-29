'use client';

import React, { useEffect, useState } from 'react';
import { portalSession, type PortalRole } from '@/services/cloudSync';
import { PmsLoginGate } from '@/components/pms/PmsLoginGate';
import { PmsWorkspace } from '@/components/pms/PmsWorkspace';

export default function PmsPage() {
  const [role, setRole] = useState<PortalRole | null>(null);
  const [checking, setChecking] = useState(true);

  const checkSession = async () => {
    setChecking(true);
    const r = await portalSession();
    setRole(r === 'pms' || r === 'admin' || r === 'owner' ? r : null);
    setChecking(false);
  };

  useEffect(() => {
    checkSession();
  }, []);

  if (checking) {
    return (
      <div className="min-h-screen bg-[#0D111A] text-white flex items-center justify-center text-xs font-bold tracking-wider uppercase">
        Checking PMS session...
      </div>
    );
  }

  if (!role) {
    return <PmsLoginGate onSuccess={checkSession} />;
  }

  return <PmsWorkspace role={role} onLoggedOut={() => setRole(null)} />;
}
