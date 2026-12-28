import type { NextConfig } from 'next'

const config: NextConfig = {
  transpilePackages: ['@veyra/api-client'],
  experimental: { useTypeScriptCli: false },
  async rewrites() {
    return [
      {
        source: '/wallet-live',
        destination: (process.env.VEYRA_API_URL || 'http://127.0.0.1:8090') + '/wallet-live',
      },
    ]
  },
  poweredByHeader: false,
  devIndicators: false,
}

export default config
