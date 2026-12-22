import type { ReactNode } from 'react';

export const metadata = {
  title: 'Relay',
  description: 'Spec-driven agentic back-office copilot',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: 'system-ui, sans-serif', margin: 0, background: '#f8fafc' }}>
        {children}
      </body>
    </html>
  );
}