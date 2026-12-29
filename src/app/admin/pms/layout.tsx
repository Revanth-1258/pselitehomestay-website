import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'PS Elite PMS | Front Desk Console',
  robots: { index: false, follow: false },
};

export default function PmsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
