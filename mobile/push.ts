import Constants, { ExecutionEnvironment } from 'expo-constants'
import { Platform } from 'react-native'

const projectId = Constants.easConfig?.projectId || process.env.EXPO_PUBLIC_EAS_PROJECT_ID
export const pushAvailable =
  process.env.EXPO_PUBLIC_PERSONAL_IOS !== '1' &&
  !!projectId &&
  Constants.executionEnvironment !== ExecutionEnvironment.StoreClient

export async function register() {
  if (!projectId || !pushAvailable) throw new Error('Для push требуется сборка с настройками EAS.')
  const notifications = await import('expo-notifications')
  if (Platform.OS === 'android') {
    await notifications.setNotificationChannelAsync('wallet', {
      name: 'Операции Veyra',
      importance: notifications.AndroidImportance.DEFAULT,
    })
  }
  if (!(await notifications.requestPermissionsAsync()).granted)
    throw new Error('Разрешите уведомления в настройках устройства.')
  try {
    return (await notifications.getExpoPushTokenAsync({ projectId })).data
  } catch {
    throw new Error('Не удалось зарегистрировать устройство. Проверьте подключение и настройки EAS.')
  }
}

export function listen(open: () => void) {
  let stopped = false
  let subscription: { remove: () => void } | undefined
  if (pushAvailable)
    void import('expo-notifications')
      .then((n) => {
        if (stopped) return
        n.setNotificationHandler({
          handleNotification: async () => ({
            shouldPlaySound: false,
            shouldSetBadge: false,
            shouldShowBanner: true,
            shouldShowList: true,
          }),
        })
        function tapped(response: import('expo-notifications').NotificationResponse | null) {
          if (response?.notification.request.content.data?.screen === 'inbox') {
            n.clearLastNotificationResponse()
            open()
          }
        }
        subscription = n.addNotificationResponseReceivedListener(tapped)
        tapped(n.getLastNotificationResponse())
      })
      .catch(() => {})
  return () => {
    stopped = true
    subscription?.remove()
  }
}
