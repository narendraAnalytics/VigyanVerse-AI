import { Tabs } from 'expo-router/js-tabs';

import { TabBar } from '@/components/tabs/tab-bar';
import { TABS } from '@/components/tabs/tabs';
import { BookColors } from '@/constants/book';

export default function TabsLayout() {
  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{ headerShown: false, animation: 'fade', sceneStyle: { backgroundColor: BookColors.paper } }}>
      {TABS.map((tab) => (
        <Tabs.Screen key={tab.name} name={tab.name} options={{ title: tab.label }} />
      ))}
    </Tabs>
  );
}
