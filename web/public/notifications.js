// The server sends an empty Web Push. All private information stays inside the wallet.
self.addEventListener('push', (event) => {
  event.waitUntil(
    self.registration.showNotification('Veyra', {
      body: 'Новая операция в демобанке',
      icon: '/icon.svg',
      tag: 'veyra-wallet',
    }),
  )
})
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    (async () => {
      const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const tab = tabs.find((t) => new URL(t.url).origin === self.location.origin)
      if (tab) {
        tab.postMessage('veyra.inbox')
        await tab.focus()
      } else await self.clients.openWindow('/?inbox=1')
    })(),
  )
})
