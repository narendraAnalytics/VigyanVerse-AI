import { Award, ListChecks, ScanLine, ScrollText } from 'lucide-react-native';

import { TabPage } from '@/components/tabs/tab-page';

export default function ExamsScreen() {
  return (
    <TabPage
      title="Exams"
      note="Practise before the big day."
      color="#8a2f3b"
      items={[
        { title: 'Chapter quizzes', about: 'Quick questions, marked at once', color: '#3d7a45', Icon: ListChecks },
        { title: 'Mock board papers', about: 'A full paper for each subject', color: '#8a2f3b', Icon: ScrollText },
        { title: 'Write on paper', about: 'Scan your pages with the camera', color: '#b85c12', Icon: ScanLine },
        { title: 'My results', about: 'Marks and where you lost them', color: '#8a6200', Icon: Award },
      ]}
    />
  );
}
