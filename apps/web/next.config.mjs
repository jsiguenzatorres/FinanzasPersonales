/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',         // requerido para Docker en VPS Hostinger
  reactStrictMode: true,
  poweredByHeader: false,
  transpilePackages: ['@flowfinance/shared', '@flowfinance/ui', '@flowfinance/finn'],
  // @google-cloud/text-to-speech (voz de Neto) usa gRPC nativo — no lo
  // empaquetes con webpack/turbopack, requiere Node runtime real.
  serverExternalPackages: ['@google-cloud/text-to-speech'],
  experimental: {
    optimizePackageImports: ['lucide-react', 'recharts'],
  },
  // La app solo muestra sus logos SVG, sin optimizar. Con esto `/_next/image` responde 404: ese procesador de imágenes
  // ha tenido fallos graves y aceptaba archivos de cualquier proyecto de Supabase. Si algún día se necesita, permitir
  // solo el host del proyecto propio, nunca `*.supabase.co`.
  images: { unoptimized: true },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(self), geolocation=()' },
        ],
      },
    ];
  },
};

export default nextConfig;
