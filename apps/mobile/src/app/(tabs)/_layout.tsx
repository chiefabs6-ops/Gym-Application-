import { StyleSheet, View } from 'react-native';
import { Tabs } from 'expo-router';
import { Apple, ClipboardList, Dumbbell, History, Settings } from 'lucide-react-native';
import { colors } from '../../theme';

import { GlowBackground } from '../../components/GlowBackground';
import { WorkoutBar } from '../../components/WorkoutBar';


export default function TabsLayout() {
  // One glow layer behind all tabs (and the tab bar); tab scenes are transparent so it shows through.
  return (
    <View style={{ flex: 1 }}>
    <GlowBackground />
    <Tabs
      // The running-workout bar takes its own space at the bottom of a tab, so it never covers a list.
      screenLayout={({ children, route }) => (
        <View style={{ flex: 1 }}>
          <View style={{ flex: 1 }}>{children}</View>
          <WorkoutBar tab={route.name} />
        </View>
      )}
      screenOptions={{
        headerShown: false,
        // The active tab brightens to white; green is kept for actions and finished training.
        // Glow look: screens are transparent over GlowBackground; the bar is 80% dark with a faint top line.
        sceneStyle: { backgroundColor: 'transparent' },
        tabBarStyle: {
          backgroundColor: 'rgba(8,10,14,0.80)',
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: 'rgba(255,255,255,0.08)',
          elevation: 0,
        },
        tabBarActiveTintColor: colors.ink,
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelStyle: { fontSize: 12 },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Workout', tabBarIcon: ({ color }) => <Dumbbell size={22} color={color} /> }} />
      <Tabs.Screen name="history" options={{ title: 'History', tabBarIcon: ({ color }) => <History size={22} color={color} /> }} />
      <Tabs.Screen name="routines" options={{ title: 'Routines', tabBarIcon: ({ color }) => <ClipboardList size={22} color={color} /> }} />
      <Tabs.Screen name="food" options={{ title: 'Food', tabBarIcon: ({ color }) => <Apple size={22} color={color} /> }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings', tabBarIcon: ({ color }) => <Settings size={22} color={color} /> }} />
    </Tabs>
    </View>
  );
}
