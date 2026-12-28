import { createContext, useContext, useState, useEffect, type ReactNode } from 'react'
import * as SecureStore from 'expo-secure-store'

const Theme = createContext({ light: false, toggle: () => {} })
export const useTheme = () => useContext(Theme)

export function Appearance({ children }: { children: ReactNode }) {
  const [light, set] = useState(false)
  useEffect(() => {
    SecureStore.getItemAsync('veyra.theme')
      .then((v) => set(v === 'light'))
      .catch(() => {})
  }, [])
  function toggle() {
    set(!light)
    void SecureStore.setItemAsync('veyra.theme', light ? 'dark' : 'light').catch(() => {})
  }
  return <Theme.Provider value={{ light, toggle }}>{children}</Theme.Provider>
}
