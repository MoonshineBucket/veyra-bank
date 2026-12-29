const { withAndroidManifest, withDangerousMod } = require('expo/config-plugins')
const fs = require('node:fs/promises')
const path = require('node:path')

module.exports = function demoAndroid(config) {
  config = withAndroidManifest(config, (config) => {
    const attributes = config.modResults.manifest.application[0].$
    attributes['android:networkSecurityConfig'] = '@xml/veyra_network'
    attributes['android:icon'] = attributes['android:roundIcon'] = '@drawable/veyra_icon'
    return config
  })
  return withDangerousMod(config, [
    'android',
    async (config) => {
      const res = path.join(config.modRequest.platformProjectRoot, 'app/src/main/res')
      async function resource(dir, file, xml) {
        await fs.mkdir(path.join(res, dir), { recursive: true })
        await fs.writeFile(path.join(res, dir, file), xml)
      }
      await resource(
        'xml',
        'veyra_network.xml',
        `<network-security-config>
  <base-config cleartextTrafficPermitted="false"/>
  <domain-config cleartextTrafficPermitted="true">
    <domain includeSubdomains="false">127.0.0.1</domain>
    <domain includeSubdomains="false">10.0.2.2</domain>
    <domain includeSubdomains="false">localhost</domain>
  </domain-config>
</network-security-config>`,
      )
      await resource(
        'drawable',
        'veyra_icon.xml',
        `<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="108dp" android:height="108dp" android:viewportWidth="40" android:viewportHeight="40">
  <path android:fillColor="#7448fb" android:pathData="M0,0h40v40h-40z"/>
  <path android:fillColor="#ffffff" android:pathData="M8,12h8l4,10 4,-10h8L23,29h-6z"/>
</vector>`,
      )
      return config
    },
  ])
}
