import { Atom, FlaskConical, Gamepad2, HeartHandshake, Leaf, LibraryBig, Presentation } from 'lucide-react-native';

import { TabPage } from '@/components/tabs/tab-page';

export default function LearnScreen() {
  return (
    <TabPage
      title="Learn"
      note="Your science shelf."
      color="#3d7a45"
      items={[
        { title: 'Physics', about: 'Light, the eye, electricity, magnetism', color: '#b85c12', Icon: Atom },
        { title: 'Chemistry', about: 'Reactions, acids, metals, carbon', color: '#b0453a', Icon: FlaskConical },
        { title: 'Biology', about: 'Life processes, heredity, environment', color: '#3d7a45', Icon: Leaf },
        { title: 'Online Class', about: 'Lessons with your AI teachers', color: '#1f5f5b', Icon: Presentation },
        { title: 'Knowledge Library', about: 'Your textbook first, then beyond', color: '#8a2f3b', Icon: LibraryBig },
        { title: 'Civic Sense', about: 'Five games for real life', color: '#8a6200', Icon: HeartHandshake },
        { title: 'Learn & Play', about: 'Science missions', color: '#6b4019', Icon: Gamepad2 },
      ]}
    />
  );
}
