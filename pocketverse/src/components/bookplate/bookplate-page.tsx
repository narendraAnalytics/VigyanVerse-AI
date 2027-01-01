import { router } from 'expo-router';
import { GraduationCap } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Field, form, MainButton, PaperPage, useForm } from '@/components/form/paper';
import { Row } from '@/components/home/ruled';
import { Bindu } from '@/components/mascot/bindu';
import { type Bookplate, loadBookplate, saveBookplate } from '@/lib/bookplate';
import { nudge, tap } from '@/lib/feel';

const THIS_YEAR = new Date().getFullYear();
const BIRTH_YEARS = Array.from({ length: 10 }, (_, i) => THIS_YEAR - 11 - i);

/** "This book belongs to": first name and birth year; class, board and language are fixed. */
export function BookplatePage() {
  const { s, line, hand, light } = useForm();
  const [plate, setPlate] = useState<Bookplate | null>(null);
  const [name, setName] = useState('');
  const [year, setYear] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    loadBookplate()
      .then((found) => {
        if (!found) return;
        setPlate(found);
        setName(found.name.slice(0, 60));
        setYear(found.birthYear);
      })
      .catch(() => setNote('No internet. Go back and try again.'));
  }, []);

  const save = async () => {
    if (!plate || !name.trim() || busy) return;
    tap();
    setBusy(true);
    setNote(null);
    try {
      await saveBookplate(plate, name.trim(), year);
      setSaved(true);
    } catch (error) {
      nudge();
      setNote((error as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const fact = (label: string, value: string) => (
    <Text allowFontScaling={false} style={light(15)}>
      {label}  <Text style={[hand(18), form.label]}>{value}</Text>
    </Text>
  );

  if (saved) {
    return (
      <PaperPage>
        <Row line={line} />
        <Row line={line} rows={3}>
          <View style={styles.middle}>
            <Bindu size={80 * s} />
          </View>
        </Row>
        <Row line={line}>
          <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={[hand(24), form.maroon, form.centre]}>
            Your bookplate is ready!
          </Text>
        </Row>
        <Row line={line}>
          <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={[hand(20), form.label, form.centre]}>
            This book belongs to {name.trim()}.
          </Text>
        </Row>
        <Row line={line} />
        <MainButton label="Open my notebook" busy={false} disabled={false} onPress={() => { tap(); router.back(); }} />
      </PaperPage>
    );
  }

  return (
    <PaperPage>
      <Row line={line}>
        <Text allowFontScaling={false} style={[hand(26), form.maroon]}>Your bookplate</Text>
      </Row>
      <Row line={line}>
        <Text allowFontScaling={false} style={[light(14), form.centre]}>Ex libris</Text>
      </Row>
      <Row line={line}>
        <Text allowFontScaling={false} style={[hand(22), form.label, form.centre]}>This book belongs to</Text>
      </Row>
      <Field label="Your first name" value={name} onChangeText={(t) => { setName(t); setNote(null); }} autoCapitalize="words" autoComplete="given-name" maxLength={60} />
      <Row line={line}>
        <View style={styles.pair}>
          {fact('Class', '10')}
          {fact('Board', 'CBSE')}
        </View>
      </Row>
      <Row line={line}>{fact('Answers in', 'English')}</Row>
      <Row line={line}>
        <Text allowFontScaling={false} style={light(15)}>Birth year (if you like)</Text>
      </Row>
      {[BIRTH_YEARS.slice(0, 5), BIRTH_YEARS.slice(5)].map((row) => (
        <Row key={row[0]} line={line}>
          <View style={styles.years}>
            {row.map((y) => (
              <Pressable
                key={y}
                accessibilityRole="button"
                accessibilityState={{ selected: year === y }}
                // A second tap takes the year away again.
                onPress={() => { tap(); setYear(year === y ? null : y); }}
                style={[styles.year, { height: line * 0.86, borderRadius: line }, year === y && styles.chosen]}>
                <Text allowFontScaling={false} style={[hand(15), year === y ? form.buttonText : form.label]}>{y}</Text>
              </Pressable>
            ))}
          </View>
        </Row>
      ))}
      <Row line={line} />
      <View style={form.note}>
        <View style={form.inline}>
          <GraduationCap size={20 * s} color="#7a4a21" />
          <Text allowFontScaling={false} style={[hand(16), form.label]}>Your teacher and your papers</Text>
        </View>
        <Text allowFontScaling={false} style={light(15)}>
          A VigyanVerse teacher checks your Exam Hall papers after the AI examiner and may change a mark. They also see your
          before / after chapter checks. Never your chats, photos, credits or email.
        </Text>
      </View>
      {note && (
        <View style={form.note} accessibilityLiveRegion="polite">
          <Text allowFontScaling={false} style={light(16)}>{note}</Text>
        </View>
      )}
      <MainButton label="Save my bookplate" busy={busy} disabled={!plate || !name.trim() || busy} onPress={() => void save()} />
    </PaperPage>
  );
}

const styles = StyleSheet.create({
  middle: { alignItems: 'center' },
  pair: { flexDirection: 'row', gap: 28 },
  years: { flexDirection: 'row', gap: 6 },
  year: { flex: 1, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: 'rgba(122,74,33,0.6)' },
  chosen: { backgroundColor: '#1f5f5b', borderColor: '#1f5f5b' },
});
