import { BodoniModa_500Medium_Italic, BodoniModa_600SemiBold } from '@expo-google-fonts/bodoni-moda';
import { Kalam_700Bold } from '@expo-google-fonts/kalam';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';

import { BookColors } from '@/constants/book';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded, error] = useFonts({ BodoniModa_500Medium_Italic, BodoniModa_600SemiBold, Kalam_700Bold });
  const ready = loaded || !!error;

  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return null;

  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: BookColors.cloth } }} />;
}
