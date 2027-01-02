import { router } from 'expo-router';
import { ChartNoAxesColumn, LogIn, LogOut, NotebookTabs, ReceiptText, UserRoundPlus, UserRoundX } from 'lucide-react-native';

import { TabPage, type Item } from '@/components/tabs/tab-page';
import { supabase } from '@/lib/supabase';
import { useBookplateMissing, useFirstName, useSignedIn } from '@/lib/use-signed-in';

export default function MeScreen() {
  const signedIn = useSignedIn();
  const name = useFirstName();
  const noBookplate = useBookplateMissing(signedIn);

  const account: Item[] = signedIn
    ? [
        {
          title: 'My bookplate',
          about: noBookplate ? 'Fill it in to finish joining' : 'Your name and class',
          color: '#1f5f5b',
          Icon: NotebookTabs,
          onPress: () => router.push('/bookplate'),
        },
        { title: 'My learning', about: 'Chapter progress and what to revise', color: '#3d7a45', Icon: ChartNoAxesColumn },
        { title: 'Credits and receipt', about: 'Your balance and where it went', color: '#8a6200', Icon: ReceiptText },
        // This phone only: the website stays signed in.
        { title: 'Sign out', about: 'On this phone only', color: '#6b4019', Icon: LogOut, onPress: () => void supabase.auth.signOut({ scope: 'local' }) },
        { title: 'Delete my account', about: 'Remove your account and its data', color: '#8a2f3b', Icon: UserRoundX },
      ]
    : [
        { title: 'Sign in', about: 'Open your notebook', color: '#1f5f5b', Icon: LogIn, onPress: () => router.push('/sign-in') },
        { title: 'Join us', about: 'New here? Make your account', color: '#8a2f3b', Icon: UserRoundPlus, onPress: () => router.push('/join') },
      ];

  return <TabPage title="Me" note={signedIn && name ? `${name}'s corner.` : 'Your own corner.'} color="#6b4019" items={account} />;
}
