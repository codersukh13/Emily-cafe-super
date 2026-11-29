import type { Metadata } from 'next';
import './globals.css';
import { AuthProvider } from '../src/auth/AuthContext';
import { ToastProvider } from '../src/components/ui/ToastProvider';
import { PwaRegister } from '../src/components/PwaRegister';

export const metadata: Metadata = {
  title: 'Emily Cafe - Restaurant Operating System',
  description: 'Enterprise-grade multi-branch restaurant management, POS, KDS & billing platform',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600;700;800&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen bg-[#FAF7F2] text-[#1F1A17] font-sans antialiased selection:bg-[#C26D3A]/20 selection:text-[#C26D3A]" suppressHydrationWarning>
        <AuthProvider>
          <ToastProvider>
            <PwaRegister />
            {children}
          </ToastProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
