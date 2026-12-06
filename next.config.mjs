/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: ["better-sqlite3"],
  devIndicators: false,
  webpack: (config) => {
    // The SQLite database lives in data/; writes to it must not trigger a dev rebuild.
    config.watchOptions = { ...config.watchOptions, ignored: ["**/node_modules/**", "**/data/**", "**/e2e/**", "**/.git/**"] };
    return config;
  },
};
export default nextConfig;
