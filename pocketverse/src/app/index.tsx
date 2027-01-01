import { View } from 'react-native';

import { Cover } from '@/components/cover/cover';
import { useImmersive } from '@/hooks/use-immersive';

export default function CoverScreen() {
  const showBars = useImmersive();
  return (
    <View style={{ flex: 1 }} onTouchStart={showBars}>
      <Cover />
    </View>
  );
}
