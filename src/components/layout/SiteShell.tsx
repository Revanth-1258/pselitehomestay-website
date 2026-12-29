'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { BookingModal } from '@/components/booking/BookingModal';
import { RoomDetailModal } from '@/components/booking/RoomDetailModal';
import { BookingInvoiceModal } from '@/components/booking/BookingInvoiceModal';
import { DevotionalAudioPlayer } from '@/components/ui/DevotionalAudioPlayer';
import { FloatingContactBar } from '@/components/layout/FloatingContactBar';
import { BookDirectPopup } from '@/components/ui/BookDirectPopup';
import { CustomCursor } from '@/components/ui/CustomCursor';

export const SiteShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const pathname = usePathname();
  const isPmsApp = pathname?.startsWith('/admin/pms');

  // /admin/pms renders as a dedicated, distraction-free full-screen front-desk console
  // without marketing navbar, footer, audio player, popups, or floating bars.
  if (isPmsApp) {
    return <main id="main" className="min-h-screen">{children}</main>;
  }

  return (
    <>
      <CustomCursor />
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100000] focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-black"
      >
        Skip to main content
      </a>
      <Navbar />
      <main id="main" className="flex-grow">{children}</main>
      <Footer />

      {/* Interactive Global Modals & Audio Concierge */}
      <RoomDetailModal />
      <BookingModal />
      <BookingInvoiceModal />
      <DevotionalAudioPlayer />
      <FloatingContactBar />
      <BookDirectPopup />
    </>
  );
};
