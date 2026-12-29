import { Pressable, Text, StyleSheet } from 'react-native'
import { useTheme } from './Appearance'
export function Button({
  label,
  onPress,
  main,
  disabled,
}: {
  label: string
  onPress: () => void
  main?: boolean
  disabled?: boolean
}) {
  const s = appStyles(useTheme().light)
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [s.button, main && s.primary, (pressed || disabled) && s.dim]}
    >
      <Text style={[s.buttonText, main && { color: 'white' }]}>{label}</Text>
    </Pressable>
  )
}

export const appStyles = (light: boolean) =>
  StyleSheet.create({
    notification: { paddingVertical: 10 },
    avatar: { height: 38, width: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
    initial: { fontSize: 18, color: '#211638', fontWeight: '700' },
    root: { flex: 1, backgroundColor: light ? '#f5f4fb' : '#101015' },
    fill: { flex: 1 },
    container: { padding: 22, gap: 14, paddingBottom: 44 },
    landing: { gap: 18, marginTop: 80 },
    brand: {
      fontSize: 30,
      fontWeight: '900',
      letterSpacing: -1.6,
      color: light ? '#6b40cd' : '#ad92ff',
    },
    row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
    title: { fontSize: 25, fontWeight: '700', color: light ? '#211e35' : 'white', letterSpacing: -0.8 },
    heading: { fontSize: 20, fontWeight: '700', color: light ? '#211e35' : 'white', marginTop: 14 },
    bold: { fontSize: 15, fontWeight: '600', color: light ? '#211e35' : 'white' },
    link: { fontSize: 15, color: light ? '#6b40cd' : '#b89eff', fontWeight: '700' },
    secondary: { fontSize: 14, color: light ? '#68627e' : '#adaaBF', lineHeight: 21 },
    dot: { width: 8, height: 8, backgroundColor: light ? '#d4cfe4' : '#525262', borderRadius: 4 },
    tab: { fontSize: 14, fontWeight: '600', paddingVertical: 12, color: light ? '#6b40cd' : '#b89eff' },
    amount: { fontSize: 37, color: 'white', fontWeight: '700', letterSpacing: -1.5 },
    card: {
      padding: 22,
      height: 194,
      borderRadius: 22,
      justifyContent: 'space-between',
      marginBottom: 0,
    },
    operation: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingBottom: 15,
      gap: 10,
      borderBottomWidth: 1,
      borderColor: light ? '#e0daec' : '#272730',
    },
    positive: { color: light ? '#067652' : '#65dca9' },
    button: {
      paddingVertical: 15,
      paddingHorizontal: 12,
      borderRadius: 15,
      backgroundColor: light ? '#e9e7f6' : '#292934',
      alignItems: 'center',
    },
    buttonText: { fontSize: 16, color: light ? '#211e35' : 'white', fontWeight: '600' },
    primary: { backgroundColor: '#8355f8' },
    dim: { opacity: 0.55 },
    error: { fontSize: 15, color: light ? '#af264e' : '#ffb2b9' },
    cover: { flex: 1, backgroundColor: '#080811bc', justifyContent: 'flex-end' },
    sheet: {
      backgroundColor: light ? '#fff' : '#1a1a22',
      borderTopLeftRadius: 26,
      borderTopRightRadius: 26,
      maxHeight: '92%',
    },
    input: {
      padding: 16,
      fontSize: 17,
      color: light ? '#211e35' : 'white',
      backgroundColor: light ? '#f5f4fb' : '#101015',
      borderRadius: 14,
    },
  })
