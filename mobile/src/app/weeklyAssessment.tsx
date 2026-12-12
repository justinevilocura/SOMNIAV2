import React, { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Alert,
  SafeAreaView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';

const formatCurrentWeekRange = () => {
  const now = new Date();
  const sunday = new Date(now);
  sunday.setDate(now.getDate() - now.getDay());
  const saturday = new Date(sunday);
  saturday.setDate(sunday.getDate() + 6);
  const fmt = (d: Date) =>
    d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return `${fmt(sunday)} – ${fmt(saturday)}`;
};

export default function WeeklyAssessmentScreen() {
  const router = useRouter();
  const dateRange = formatCurrentWeekRange();

  const [q1Nights, setQ1Nights] = useState(0);
  const [q2Nights, setQ2Nights] = useState(0);
  const [q3Nights, setQ3Nights] = useState(0);
  const [q4Daytime, setQ4Daytime] = useState<
    'Never' | 'Rarely' | 'Sometimes' | 'Often' | 'Always'
  >('Sometimes');
  const [q5Duration, setQ5Duration] = useState<
    'Less than 1 month' | '1–3 months' | '3 months or longer'
  >('Less than 1 month');
  const [q6Environment, setQ6Environment] = useState<'Yes' | 'No' | 'Sometimes'>('Yes');

  const handleSubmit = async () => {
    try {
      const entry = {
        id: Date.now().toString(),
        dateRange,
        submittedAt: new Date().toISOString(),
        q1Nights,
        q2Nights,
        q3Nights,
        q4Daytime,
        q5Duration,
        q6Environment,
      };
      const existing = await AsyncStorage.getItem('weeklyAssessments');
      const list = existing ? JSON.parse(existing) : [];
      await AsyncStorage.setItem('weeklyAssessments', JSON.stringify([entry, ...list]));
      await AsyncStorage.setItem('lastWeeklyAssessmentDate', entry.submittedAt);

      const token = await AsyncStorage.getItem('token');
      if (token) {
        const backendUrl =
          process.env.EXPO_PUBLIC_API_URL || 'https://somniav2-production.up.railway.app';
        await fetch(`${backendUrl}/api/sleep-log/weekly-assessment`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(entry),
        });
      }

      Alert.alert('Assessment Saved', 'Your weekly sleep assessment has been recorded.', [
        { text: 'OK', onPress: () => router.back() },
      ]);
    } catch {
      Alert.alert('Error', 'Could not save your assessment. Please try again.');
    }
  };

  const renderStepper = (
    num: number,
    question: string,
    value: number,
    onChange: (v: number) => void
  ) => (
    <View style={styles.questionBlock}>
      <Text style={styles.questionText}>
        <Text style={styles.questionNumber}>{num}. </Text>
        {question}
      </Text>
      <View style={styles.stepperContainer}>
        <TouchableOpacity
          style={styles.stepperBtn}
          onPress={() => onChange(Math.max(0, value - 1))}
          activeOpacity={0.7}
        >
          <Text style={styles.stepperBtnText}>−</Text>
        </TouchableOpacity>
        <View style={styles.stepperValueWrap}>
          <Text style={styles.stepperValueNum}>{value}</Text>
          <Text style={styles.stepperValueSuffix}> of 7 nights</Text>
        </View>
        <TouchableOpacity
          style={styles.stepperBtn}
          onPress={() => onChange(Math.min(7, value + 1))}
          activeOpacity={0.7}
        >
          <Text style={styles.stepperBtnText}>+</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.contentContainer}
        showsVerticalScrollIndicator={false}
      >
        {/* Back Header */}
        <TouchableOpacity
          style={styles.backRow}
          onPress={() => router.back()}
          activeOpacity={0.7}
        >
          <Ionicons name="chevron-back" size={20} color="#cbd5e1" />
          <Text style={styles.backText}>Sleep Log</Text>
        </TouchableOpacity>

        {/* Title & Subtitle */}
        <Text style={styles.title}>Weekly Sleep Assessment</Text>
        <Text style={styles.subtitle}>
          Think about the past 7 days ({dateRange}). Answer as honestly as you can; there are no
          right or wrong answers.
        </Text>

        {/* Questions Card */}
        <View style={styles.card}>
          {renderStepper(
            1,
            'During the past 7 days, on how many nights did you have difficulty falling asleep?',
            q1Nights,
            setQ1Nights
          )}

          <View style={styles.divider} />

          {renderStepper(
            2,
            'On how many nights did you wake up during the night and have difficulty falling asleep again?',
            q2Nights,
            setQ2Nights
          )}

          <View style={styles.divider} />

          {renderStepper(
            3,
            'On how many nights did you wake up earlier than intended and could not fall asleep again?',
            q3Nights,
            setQ3Nights
          )}

          <View style={styles.divider} />

          {/* Question 4 */}
          <View style={styles.questionBlock}>
            <Text style={styles.questionText}>
              <Text style={styles.questionNumber}>4. </Text>
              How often did sleep difficulties affect your daytime activities?
            </Text>
            <View style={styles.pillsWrap}>
              {(['Never', 'Rarely', 'Sometimes', 'Often', 'Always'] as const).map((opt) => {
                const selected = q4Daytime === opt;
                return (
                  <TouchableOpacity
                    key={opt}
                    style={[styles.pill, selected && styles.pillSelected]}
                    onPress={() => setQ4Daytime(opt)}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.pillText, selected && styles.pillTextSelected]}>
                      {opt}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          <View style={styles.divider} />

          {/* Question 5 */}
          <View style={styles.questionBlock}>
            <Text style={styles.questionText}>
              <Text style={styles.questionNumber}>5. </Text>
              How long have you been experiencing these sleep difficulties?
            </Text>
            <View style={{ gap: 10, marginTop: 10 }}>
              {(['Less than 1 month', '1–3 months', '3 months or longer'] as const).map((opt) => {
                const selected = q5Duration === opt;
                return (
                  <TouchableOpacity
                    key={opt}
                    style={[styles.radioRow, selected && styles.radioRowSelected]}
                    onPress={() => setQ5Duration(opt)}
                    activeOpacity={0.7}
                  >
                    <View style={[styles.radioOuter, selected && styles.radioOuterSelected]}>
                      {selected && <View style={styles.radioInner} />}
                    </View>
                    <Text style={[styles.radioText, selected && styles.radioTextSelected]}>
                      {opt}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          <View style={styles.divider} />

          {/* Question 6 */}
          <View style={styles.questionBlock}>
            <Text style={styles.questionText}>
              <Text style={styles.questionNumber}>6. </Text>
              Did you have enough time and a suitable environment to sleep during the past 7 days?
            </Text>
            <View style={styles.segmentedRow}>
              {(['Yes', 'No', 'Sometimes'] as const).map((opt) => {
                const selected = q6Environment === opt;
                return (
                  <TouchableOpacity
                    key={opt}
                    style={[styles.segmentBtn, selected && styles.segmentBtnSelected]}
                    onPress={() => setQ6Environment(opt)}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.segmentText, selected && styles.segmentTextSelected]}>
                      {opt}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        </View>

        {/* Submit Button */}
        <TouchableOpacity
          style={styles.submitBtn}
          onPress={handleSubmit}
          activeOpacity={0.85}
        >
          <Text style={styles.submitBtnText}>Submit Assessment</Text>
        </TouchableOpacity>

        <Text style={styles.footerNote}>
          Your answers help SOMNiA spot recurring sleep patterns. This is not a medical diagnosis.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#0f0e1a',
  },
  container: {
    flex: 1,
    backgroundColor: '#0f0e1a',
  },
  contentContainer: {
    padding: 20,
    paddingBottom: 40,
  },
  backRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  backText: {
    color: '#cbd5e1',
    fontSize: 14,
    marginLeft: 4,
  },
  title: {
    color: '#ffffff',
    fontSize: 24,
    fontWeight: '800',
    marginBottom: 8,
  },
  subtitle: {
    color: '#94a3b8',
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 20,
  },
  card: {
    backgroundColor: '#18182b',
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(139, 92, 246, 0.2)',
    marginBottom: 22,
  },
  questionBlock: {
    paddingVertical: 6,
  },
  questionText: {
    color: '#f1f5f9',
    fontSize: 14,
    fontWeight: '600',
    lineHeight: 20,
  },
  questionNumber: {
    color: '#a78bfa',
    fontWeight: '700',
  },
  divider: {
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    marginVertical: 16,
  },
  stepperContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#111122',
    borderRadius: 999,
    padding: 6,
    marginTop: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  stepperBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#242340',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperBtnText: {
    color: '#e2e8f0',
    fontSize: 20,
    fontWeight: '600',
  },
  stepperValueWrap: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  stepperValueNum: {
    color: '#c084fc',
    fontSize: 18,
    fontWeight: '800',
  },
  stepperValueSuffix: {
    color: '#94a3b8',
    fontSize: 13,
  },
  pillsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 12,
  },
  pill: {
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: '#111122',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  pillSelected: {
    backgroundColor: 'rgba(139, 92, 246, 0.25)',
    borderColor: '#8b5cf6',
  },
  pillText: {
    color: '#cbd5e1',
    fontSize: 13,
    fontWeight: '500',
  },
  pillTextSelected: {
    color: '#ffffff',
    fontWeight: '700',
  },
  radioRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#111122',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  radioRowSelected: {
    backgroundColor: 'rgba(139, 92, 246, 0.2)',
    borderColor: '#8b5cf6',
  },
  radioOuter: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: '#64748b',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  radioOuterSelected: {
    borderColor: '#a78bfa',
  },
  radioInner: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#a78bfa',
  },
  radioText: {
    color: '#cbd5e1',
    fontSize: 14,
  },
  radioTextSelected: {
    color: '#ffffff',
    fontWeight: '700',
  },
  segmentedRow: {
    flexDirection: 'row',
    backgroundColor: '#111122',
    borderRadius: 999,
    padding: 4,
    marginTop: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 999,
    alignItems: 'center',
  },
  segmentBtnSelected: {
    backgroundColor: 'rgba(139, 92, 246, 0.28)',
    borderWidth: 1,
    borderColor: '#8b5cf6',
  },
  segmentText: {
    color: '#94a3b8',
    fontSize: 13,
    fontWeight: '600',
  },
  segmentTextSelected: {
    color: '#ffffff',
    fontWeight: '700',
  },
  submitBtn: {
    backgroundColor: '#8b5cf6',
    borderRadius: 999,
    paddingVertical: 15,
    alignItems: 'center',
    marginBottom: 14,
  },
  submitBtnText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
  },
  footerNote: {
    color: '#64748b',
    fontSize: 11,
    textAlign: 'center',
    lineHeight: 16,
  },
});
