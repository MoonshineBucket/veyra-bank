const { withEntitlementsPlist } = require('expo/config-plugins')

// Expo automatically enables APNs, which Apple's Personal Team cannot sign.
module.exports = (config) =>
  withEntitlementsPlist(config, (result) => {
    delete result.modResults['aps-environment']
    return result
  })
