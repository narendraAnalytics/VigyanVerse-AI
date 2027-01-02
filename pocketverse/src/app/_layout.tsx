import { BodoniModa_500Medium_Italic, BodoniModa_600SemiBold } from '@expo-google-fonts/bodoni-moda';
import { Kalam_400Regular, Kalam_700Bold } from '@expo-google-fonts/kalam';
import { Literata_500Medium, Literata_700Bold } from '@expo-google-fonts/literata';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';

import { BookColors } from '@/constants/book';
import { useImmersive } from '@/hooks/use-immersive';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded, error] = useFonts({ BodoniModa_500Medium_Italic, BodoniModa_600SemiBold, Kalam_400Regular, Kalam_700Bold, Literata_500Medium, Literata_700Bold });
  const ready = loaded || !!error;
  const showBars = useImmersive();

  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <KeyboardProvider>
        <View style={{ flex: 1 }} onTouchStart={showBars}>
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: BookColors.cloth } }}>
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="sign-in" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="join" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="forgot" options={{ animation: 'slide_from_right' }} />
            <Stack.Screen name="bookplate" options={{ animation: 'slide_from_right' }} />
          </Stack>
        </View>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}
