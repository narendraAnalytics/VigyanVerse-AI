import { Camera, Keyboard, Mic, NotebookPen } from 'lucide-react-native';

import { TabPage } from '@/components/tabs/tab-page';

export default function AskScreen() {
  return (
    <TabPage
      title="Ask"
      note="Stuck on something? Ask your AI tutor."
      color="#1f5f5b"
      items={[
        { title: 'Type a doubt', about: 'A short answer from your textbook', color: '#1f5f5b', Icon: Keyboard },
        { title: 'Speak it', about: 'Say your question aloud', color: '#b85c12', Icon: Mic },
        { title: 'Photo of your notes', about: 'Take a picture and ask about it', color: '#3d7a45', Icon: Camera },
        { title: 'Check my homework', about: 'Photograph your written answer', color: '#8a2f3b', Icon: NotebookPen },
      ]}
    />
  );
}
