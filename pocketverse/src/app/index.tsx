import { View } from 'react-native';

import { Book } from '@/components/book/book';
import { useImmersive } from '@/hooks/use-immersive';

export default function BookScreen() {
  const showBars = useImmersive();
  return (
    <View style={{ flex: 1 }} onTouchStart={showBars}>
      <Book />
    </View>
  );
}
