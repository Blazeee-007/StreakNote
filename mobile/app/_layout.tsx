import { useReminders } from '../src/reminders'
import { Tabs } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { usePalette } from '../src/ui'
import { useCloud } from '../src/cloud'
import { Welcome, Setup } from '../src/Welcome'
import { useData } from '../src/store'
import { launch } from '../src/core'
import { useState, useEffect } from 'react'
const client = new QueryClient()
const tabs = [
  ['index', 'Home', 'home-outline'],
  ['tasks', 'Tasks', 'checkbox-outline'],
  ['add', 'Quick Add', 'add-circle'],
  ['notes', 'Notes', 'document-text-outline'],
  ['calendar', 'Calendar', 'calendar-outline'],
] as const
export default function Layout() {
  useCloud()
  const p = usePalette()
  const [shown, show] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => show(true), 650)
    return () => clearTimeout(t)
  }, [])
  const { ready, owner, guest, items } = useData()
  const view = launch(ready && shown, owner, guest, items.find((x) => x.id === 'prefs')?.step)
  useReminders(view === 'home')
  return (
    <QueryClientProvider client={client}>
      {view === 'home' ? (
        <Tabs
          key={owner}
          screenOptions={{
            headerShown: false,
            tabBarActiveTintColor: p.accent,
            tabBarInactiveTintColor: p.muted,
            tabBarStyle: { backgroundColor: p.card, borderTopColor: p.line },
          }}
        >
          {tabs.map(([name, title, icon]) => (
            <Tabs.Screen
              key={name}
              name={name}
              options={{
                title,
                tabBarIcon: ({ color }) => (
                  <Ionicons name={icon} size={name === 'add' ? 34 : 23} color={color} />
                ),
              }}
            />
          ))}
          <Tabs.Screen name="profile" options={{ href: null }} />
        </Tabs>
      ) : view === 'setup' ? (
        <Setup />
      ) : (
        <Welcome splash={view === 'splash'} />
      )}
    </QueryClientProvider>
  )
}
