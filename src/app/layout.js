import InteractiveBackground from "@/components/ui/InteractiveBackground";
import "./globals.css";

const TITLE = 'NXT Financial Group | Agent Back Office';
const DESCRIPTION = 'The back office for NXT Financial Group agents. Leads, clients, commissions, training and your team in one place.';

export const metadata = {
  // metadataBase turns the picture path below into a full address, which link previews need.
  metadataBase: new URL('https://crm.nxtfinancialgroup.com'),
  title: TITLE,
  description: DESCRIPTION,
  // What WhatsApp, iMessage, Slack and others show when the link is shared.
  openGraph: {
    type: 'website',
    siteName: 'NXT Financial Group',
    title: TITLE,
    description: DESCRIPTION,
    url: '/',
    images: [{ url: '/og-image.png', width: 1200, height: 630, alt: 'NXT Financial Group' }],
  },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION, images: ['/og-image.png'] },
  icons: {
    icon: "/favicon.png",
    apple: "/favicon.png",
  },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <main style={{ position: 'relative', zIndex: 1, minHeight: '100vh', backgroundColor: 'transparent' }}>
          {children}
        </main>
      </body>
    </html>
  );
}
