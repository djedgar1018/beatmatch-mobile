import { Tabs } from 'expo-router';
import { Text } from 'react-native';
import { Colors } from '../../constants/colors';
import { Ionicons } from '@expo/vector-icons';

function TabIcon({ name, focused }: { name: React.ComponentProps<typeof Ionicons>['name']; focused: boolean }) {
  return <Ionicons name={name} size={focused ? 24 : 22} color={focused ? Colors.primary : Colors.textMuted} />;
}

export default function TabLayout() {
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: Colors.surface },
        headerTintColor: Colors.text,
        headerTitleStyle: { fontWeight: '700', fontSize: 17, color: Colors.text },
        tabBarStyle: {
          backgroundColor: Colors.tabBar,
          borderTopColor: Colors.tabBarBorder,
          borderTopWidth: 1,
          paddingTop: 6,
          paddingBottom: 2,
          height: 62,
        },
        tabBarActiveTintColor: Colors.primary,
        tabBarInactiveTintColor: Colors.textMuted,
        tabBarLabelStyle: { fontSize: 10, fontWeight: '600', marginTop: 2 },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Discover', headerShown: false, tabBarIcon: ({ focused }) => <TabIcon name={focused ? "headset" : "headset-outline"} focused={focused} /> }} />
      <Tabs.Screen name="bookings" options={{ title: 'Bookings', headerTitle: 'Bookings', tabBarIcon: ({ focused }) => <TabIcon name={focused ? "calendar" : "calendar-outline"} focused={focused} /> }} />
      <Tabs.Screen name="messages" options={{ title: 'Messages', headerTitle: 'Messages', tabBarIcon: ({ focused }) => <TabIcon name={focused ? "chatbubbles" : "chatbubbles-outline"} focused={focused} /> }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile', headerTitle: 'Profile', tabBarIcon: ({ focused }) => <TabIcon name={focused ? "person" : "person-outline"} focused={focused} /> }} />
      <Tabs.Screen name="more" options={{ title: 'More', headerTitle: 'Mix Match', tabBarIcon: ({ focused }) => <TabIcon name="ellipsis-horizontal" focused={focused} /> }} />
    </Tabs>
  );
}
