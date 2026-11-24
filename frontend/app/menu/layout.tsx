import { AppShell } from '../../src/components/AppShell';

export default function MenuLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <AppShell>{children}</AppShell>;
}

