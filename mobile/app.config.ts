import type { ConfigContext, ExpoConfig } from 'expo/config'

// Device credentials stay with the developer or the build service.
export default ({ config }: ConfigContext): ExpoConfig => {
  const personal = process.env.EXPO_PUBLIC_PERSONAL_IOS === '1'
  const projectId = !personal && (process.env.EXPO_PUBLIC_EAS_PROJECT_ID ?? config.extra?.eas?.projectId)
  const googleServicesFile = process.env.GOOGLE_SERVICES_JSON
  return {
    ...config,
    name: config.name ?? 'Veyra',
    slug: config.slug ?? 'veyra-bank',
    ...(personal && {
      ios: { ...config.ios, icon: './veyra-ios.png', bundleIdentifier: 'com.veyra.bank.personal' },
      plugins: ['./plugins/personal-ios', ...(config.plugins ?? [])],
    }),
    ...(projectId && { extra: { ...config.extra, eas: { ...config.extra?.eas, projectId } } }),
    ...(googleServicesFile && { android: { ...config.android, googleServicesFile } }),
  }
}
