/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: ['firebase-admin', 'jose', 'jwks-rsa', 'xml-crypto', 'stripe'],
  // The slide decks are read from disk by the deck route, so they must ship with that function.
  outputFileTracingIncludes: {
    '/dashboard/business/presentations/*/deck': ['./presentations/*.html'],
    // Agreement PDFs read from disk by the signed-PDF and preview routes.
    '/api/documents/*': ['./agreement-templates/*.pdf', './public/documents/*.pdf'],
  },
};

export default nextConfig;
