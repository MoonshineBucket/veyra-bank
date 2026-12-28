import type { NextConfig } from 'next'

const config: NextConfig = {
  transpilePackages: ['@veyra/api-client'],
  experimental: { useTypeScriptCli: false },
  poweredByHeader: false,
  devIndicators: false,
}

export default config
