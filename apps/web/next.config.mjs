/** @type {import('next').NextConfig} */
const nextConfig = {
  // Phase 1b: server-side calls go to the NestJS API; browser calls use the
  // absolute URL so dev (3001 -> 3000) works without a proxy.
  env: {
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000/api',
  },
};

export default nextConfig;