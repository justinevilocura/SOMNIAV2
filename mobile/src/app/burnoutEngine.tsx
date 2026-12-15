import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  Modal,
  Image,
  StatusBar,
  Pressable,
  TextInput,
} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Toast from 'react-native-toast-message';
import homeStyles from '../assets/styles/home.styles';

const backendUrl =
  process.env.EXPO_PUBLIC_API_URL || 'https://somniav2-production.up.railway.app';

const getRecommendedTargetHours = (age?: number, birthdate?: string): number => {
  let ageMonths = 25 * 12;
  let ageYears = 25;
  if (typeof age === 'number' && age > 0) {
    ageYears = age;
    ageMonths = age * 12;
  } else if (birthdate) {
    const birth = new Date(birthdate);
    if (!isNaN(birth.getTime())) {
      const now = new Date();
      ageMonths =
        (now.getFullYear() - birth.getFullYear()) * 12 + (now.getMonth() - birth.getMonth());
      ageYears = ageMonths / 12;
    }
  }
  if (ageMonths <= 3) return 15.5;
  if (ageMonths <= 12) return 14;
  if (ageYears <= 2) return 12.5;
  if (ageYears <= 5) return 11.5;
  if (ageYears <= 12) return 10.5;
  if (ageYears <= 17) return 9;
  if (ageYears <= 64) return 8;
  return 7.5;
};

type FilterMode = '7d' | '14d' | 'high_debt' | 'high_fatigue';

interface DayTrendRow {
  dateStr: string;
  label: string;
  sleepHours: number;
  sleepDebt: number;
  fatigueLevel: number | null; // 1..4
  fatigueTag: string | null;
  burnoutRisk: 'Low' | 'Moderate' | 'Critical';
}

const FATIGUE_OPTIONS = [
  { level: 1, label: 'Alert', icon: 'sunny-outline' as const, color: '#34d399' },
  { level: 2, label: 'Mild', icon: 'partly-sunny-outline' as const, color: '#38bdf8' },
  { level: 3, label: 'Tired', icon: 'cloudy-outline' as const, color: '#fbbf24' },
  { level: 4, label: 'Exhausted', icon: 'thunderstorm-outline' as const, color: '#f87171' },
];

const FATIGUE_TAGS = ['Heavy Workload', 'Poor Sleep', 'Late Screen', 'High Stress'];

export default function BurnoutEngineScreen() {
  const router = useRouter();

  const [userName, setUserName] = useState('User');
  const [userEmail, setUserEmail] = useState('');
  const [userProfilePic, setUserProfilePic] = useState<string | null>(null);
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  const [isLoading, setIsLoading] = useState(true);
  const [targetHours, setTargetHours] = useState(8);
  const [sessions, setSessions] = useState<any[]>([]);
  const [fatigueLogs, setFatigueLogs] = useState<any[]>([]);

  // Query Engine state
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<FilterMode>('7d');

  // Streamlined 1-Tap Fatigue Logger state
  const [selectedTag, setSelectedTag] = useState<string>('Heavy Workload');

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      setIsLoading(true);
      const savedFatigue = await AsyncStorage.getItem('fatigueLogs');
      if (savedFatigue) {
        const parsed = JSON.parse(savedFatigue);
        if (Array.isArray(parsed)) setFatigueLogs(parsed);
      }

      const token = await AsyncStorage.getItem('token');
      if (!token) {
        setIsLoading(false);
        return;
      }

      const userRes = await fetch(`${backendUrl}/api/user/data`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const userJson = await userRes.json();
      if (userJson.success && userJson.userData) {
        setUserName(userJson.userData.name || 'User');
        setUserEmail(userJson.userData.email || '');
        if (userJson.userData.profilePicture || userJson.userData.avatar) {
          setUserProfilePic(userJson.userData.profilePicture || userJson.userData.avatar);
        }
        setTargetHours(
          getRecommendedTargetHours(userJson.userData.age, userJson.userData.birthdate)
        );
      }

      const sleepRes = await fetch(`${backendUrl}/api/sleepSession/history`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const sleepJson = await sleepRes.json();
      const rawSessions =
        sleepJson?.data?.sessions || sleepJson?.sleepSessions || sleepJson?.sessions || [];
      const wearableList: any[] = Array.isArray(rawSessions) ? rawSessions : [];

      // Merge local manual sleepLogs for days without a wearable session
      try {
        const logsStr = await AsyncStorage.getItem('sleepLogs');
        if (logsStr) {
          const parsedLogs = JSON.parse(logsStr);
          if (Array.isArray(parsedLogs)) {
            parsedLogs.forEach((l: any) => {
              const logDate = new Date(l.date || l.bedtime);
              if (!isNaN(logDate.getTime())) {
                const dStr = logDate.toDateString();
                const exists = wearableList.some(
                  (s) => new Date(s.endTime || s.startTime).toDateString() === dStr
                );
                if (!exists && typeof l.totalDurationMinutes === 'number') {
                  const endD = new Date(logDate);
                  endD.setHours(8, 0, 0, 0);
                  const startD = new Date(endD.getTime() - l.totalDurationMinutes * 60000);
                  wearableList.push({
                    startTime: startD.toISOString(),
                    endTime: endD.toISOString(),
                  });
                }
              }
            });
          }
        }
      } catch {
        // ignore storage errors
      }

      setSessions(wearableList);
    } catch (err) {
      console.log('Error loading burnout engine:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleQuickLogFatigue = async (level: number, label: string) => {
    const entry = {
      id: Date.now().toString(),
      dateStr: new Date().toDateString(),
      createdAt: new Date().toISOString(),
      level,
      label,
      tag: selectedTag,
    };
    const filtered = fatigueLogs.filter((f) => f.dateStr !== entry.dateStr);
    const updated = [entry, ...filtered];
    setFatigueLogs(updated);
    await AsyncStorage.setItem('fatigueLogs', JSON.stringify(updated));
    Toast.show({
      type: 'success',
      text1: `Fatigue Logged: ${label}`,
      text2: `Tagged "${selectedTag}" for today.`,
    });
  };

  const { rows, queryMs } = useMemo(() => {
    const startMs = Date.now();
    const daysCount = filterMode === '14d' ? 14 : 7;
    const result: DayTrendRow[] = [];

    for (let i = 0; i < daysCount; i++) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dateStr = d.toDateString();
      const label = d.toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      });

      const daySessions = sessions.filter(
        (s) => new Date(s.endTime || s.startTime).toDateString() === dateStr
      );
      const sleepHours = daySessions.reduce((acc, s) => {
        const st = new Date(s.startTime).getTime();
        const en = new Date(s.endTime || s.startTime).getTime();
        let netMs = Math.max(0, en - st);
        if (Array.isArray(s.stages) && s.stages.length > 0) {
          let stageMs = 0;
          s.stages.forEach((stage: any) => {
            if (
              stage.stage !== 1 &&
              stage.stage !== 3 &&
              stage.stage !== 'AWAKE' &&
              stage.stage !== 'OUT_OF_BED'
            ) {
              stageMs += Math.max(
                0,
                new Date(stage.endTime).getTime() - new Date(stage.startTime).getTime()
              );
            }
          });
          if (stageMs > 0) netMs = stageMs;
        }
        return acc + netMs / (1000 * 60 * 60);
      }, 0);

      const roundedSleep = Math.round(sleepHours * 10) / 10;
      const sleepDebt =
        roundedSleep > 0 ? Math.round(Math.max(0, targetHours - roundedSleep) * 10) / 10 : 0;

      const fat = fatigueLogs.find((f) => f.dateStr === dateStr);
      const fatigueLevel = fat ? fat.level : null;
      const fatigueTag = fat ? fat.tag : null;

      let burnoutRisk: 'Low' | 'Moderate' | 'Critical' = 'Low';
      if (sleepDebt >= 2.5 || (fatigueLevel !== null && fatigueLevel >= 4)) {
        burnoutRisk = 'Critical';
      } else if (sleepDebt >= 1 || (fatigueLevel !== null && fatigueLevel >= 3)) {
        burnoutRisk = 'Moderate';
      }

      result.push({
        dateStr,
        label,
        sleepHours: roundedSleep,
        sleepDebt,
        fatigueLevel,
        fatigueTag,
        burnoutRisk,
      });
    }

    const filtered = result.filter((r) => {
      if (filterMode === 'high_debt' && r.sleepDebt < 1.5) return false;
      if (filterMode === 'high_fatigue' && (r.fatigueLevel === null || r.fatigueLevel < 3))
        return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const hay = `${r.label} ${r.burnoutRisk} ${r.fatigueTag || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const elapsed = Math.max(1, Date.now() - startMs);
    return { rows: filtered, queryMs: elapsed };
  }, [sessions, fatigueLogs, filterMode, searchQuery, targetHours]);

  const todayFatigue = fatigueLogs.find((f) => f.dateStr === new Date().toDateString());

  return (
    <LinearGradient colors={['#1a1a2e', '#23234b']} style={homeStyles.background}>
      <StatusBar barStyle="light-content" />

      {/* Top Navigation Bar (Exact match with Home Dashboard) */}
      <View style={homeStyles.header}>
        <View style={homeStyles.headerLeft}>
          <TouchableOpacity
            style={homeStyles.menuButton}
            onPress={() => setIsMenuOpen(true)}
            activeOpacity={0.7}
          >
            <Ionicons name="menu-outline" size={28} color="#fff" />
          </TouchableOpacity>
          <Image
            source={
              userProfilePic
                ? { uri: userProfilePic }
                : require('../assets/images/default-avatar.png')
            }
            style={homeStyles.avatar}
          />
          <View>
            <Text style={homeStyles.greeting}>Welcome,</Text>
            <Text style={homeStyles.profileName}>{userName}</Text>
          </View>
        </View>
        <View style={homeStyles.headerRight}>
          <TouchableOpacity
            style={homeStyles.notificationBellWrapper}
            onPress={() => router.push('/notifications' as any)}
            activeOpacity={0.7}
          >
            <Ionicons name="notifications-outline" size={26} color="#fff" />
          </TouchableOpacity>
          <TouchableOpacity
            style={homeStyles.profileButton}
            onPress={() => router.replace({ pathname: '/home', params: { tab: 'profile' } })}
            activeOpacity={0.7}
          >
            <Ionicons name="settings-outline" size={26} color="#fff" />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={{ padding: 18, paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.pageTitle}>Burnout & Fatigue</Text>
        <Text style={styles.pageSub}>
          Rapid 1-Tap Fatigue Logger & Burnout Risk Query Engine
        </Text>

        {/* 1. Streamlined 1-Tap Subjective Fatigue Logger */}
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <Ionicons name="flash-outline" size={20} color="#fbbf24" />
            <Text style={styles.cardTitle}>Quick Fatigue Logger (1-Tap)</Text>
          </View>
          <Text style={styles.cardSub}>
            Select a context tag, then tap your current fatigue level to log instantly.
          </Text>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ marginVertical: 10 }}
          >
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {FATIGUE_TAGS.map((tag) => {
                const active = selectedTag === tag;
                return (
                  <TouchableOpacity
                    key={tag}
                    style={[styles.tagPill, active && styles.tagPillActive]}
                    onPress={() => setSelectedTag(tag)}
                  >
                    <Text style={[styles.tagText, active && styles.tagTextActive]}>{tag}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </ScrollView>

          <View style={styles.fatigueRow}>
            {FATIGUE_OPTIONS.map((opt) => {
              const isToday = todayFatigue?.level === opt.level;
              return (
                <TouchableOpacity
                  key={opt.level}
                  style={[
                    styles.fatigueBtn,
                    isToday && {
                      borderColor: opt.color,
                      backgroundColor: 'rgba(255,255,255,0.1)',
                    },
                  ]}
                  onPress={() => handleQuickLogFatigue(opt.level, opt.label)}
                  activeOpacity={0.75}
                >
                  <Ionicons name={opt.icon} size={22} color={opt.color} />
                  <Text style={styles.fatigueLabel}>{opt.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* 2. AI-Driven Burnout Risk Query Engine */}
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <Ionicons name="search-outline" size={20} color="#60a5fa" />
            <Text style={styles.cardTitle}>Burnout Risk Query Engine</Text>
          </View>
          <Text style={styles.querySpeed}>
            Query executed in {queryMs}ms (≤ 3s SLA) · {rows.length} matching{' '}
            {rows.length === 1 ? 'day' : 'days'}
          </Text>

          <TextInput
            style={styles.searchInput}
            placeholder="Filter by day, risk (Critical/Moderate), or tag..."
            placeholderTextColor="#64748b"
            value={searchQuery}
            onChangeText={setSearchQuery}
          />

          <View style={styles.filterRow}>
            {(
              [
                { id: '7d', label: '7 Days' },
                { id: '14d', label: '14 Days' },
                { id: 'high_debt', label: 'High Debt' },
                { id: 'high_fatigue', label: 'High Fatigue' },
              ] as { id: FilterMode; label: string }[]
            ).map((f) => (
              <TouchableOpacity
                key={f.id}
                style={[styles.filterPill, filterMode === f.id && styles.filterPillActive]}
                onPress={() => setFilterMode(f.id)}
              >
                <Text
                  style={[styles.filterText, filterMode === f.id && styles.filterTextActive]}
                >
                  {f.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {isLoading ? (
            <ActivityIndicator size="large" color="#60a5fa" style={{ marginVertical: 24 }} />
          ) : rows.length === 0 ? (
            <Text style={styles.emptyText}>No days match your current filter.</Text>
          ) : (
            <>
              <View style={{ gap: 10, marginTop: 12 }}>
                {rows.map((r) => {
                  const riskColor =
                    r.burnoutRisk === 'Critical'
                      ? '#f87171'
                      : r.burnoutRisk === 'Moderate'
                      ? '#fbbf24'
                      : '#34d399';
                  const riskBg =
                    r.burnoutRisk === 'Critical'
                      ? 'rgba(239, 68, 68, 0.16)'
                      : r.burnoutRisk === 'Moderate'
                      ? 'rgba(245, 158, 11, 0.16)'
                      : 'rgba(16, 185, 129, 0.16)';

                  const fillPct =
                    r.sleepHours > 0
                      ? Math.min(100, Math.round((r.sleepHours / targetHours) * 100))
                      : 0;
                  const fatigueObj = FATIGUE_OPTIONS.find((f) => f.level === r.fatigueLevel);

                  let reasonText = 'No sleep data recorded for this day.';
                  if (r.sleepHours > 0) {
                    if (r.burnoutRisk === 'Critical') {
                      reasonText = `High sleep deficit (${r.sleepDebt}h below ${targetHours}h target)${
                        r.fatigueTag ? ` • ${r.fatigueTag}` : ''
                      }. Prioritize earlier rest.`;
                    } else if (r.burnoutRisk === 'Moderate') {
                      reasonText = `Mild sleep deficit (${r.sleepDebt}h)${
                        fatigueObj ? ` with ${fatigueObj.label} fatigue` : ''
                      }. Pace demanding tasks.`;
                    } else {
                      reasonText = `Healthy recovery (${r.sleepHours}h of ${targetHours}h target). Low exhaustion risk.`;
                    }
                  }

                  return (
                    <View key={r.dateStr} style={styles.resultRow}>
                      <View style={styles.resultTopRow}>
                        <Text style={styles.resultDate}>{r.label}</Text>
                        <View style={[styles.riskBadge, { backgroundColor: riskBg }]}>
                          <Text style={[styles.riskBadgeText, { color: riskColor }]}>
                            {r.burnoutRisk}
                          </Text>
                        </View>
                      </View>

                      <Text style={styles.resultSub}>
                        Sleep: {r.sleepHours > 0 ? `${r.sleepHours}h / ${targetHours}h` : '—'} · Debt:{' '}
                        {r.sleepDebt}h · Fatigue:{' '}
                        {fatigueObj ? `${fatigueObj.label} (${fatigueObj.level}/4)` : 'Not logged'}
                      </Text>

                      {/* Sleep vs Target Progress Bar */}
                      <View style={styles.progressTrack}>
                        <View
                          style={[
                            styles.progressFill,
                            { width: `${fillPct}%`, backgroundColor: riskColor },
                          ]}
                        />
                      </View>

                      <Text style={styles.resultReason}>{reasonText}</Text>
                    </View>
                  );
                })}
              </View>
            </>
          )}
        </View>
      </ScrollView>

      {/* Navigation Drawer */}
      <Modal
        visible={isMenuOpen}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setIsMenuOpen(false)}
      >
        <View style={homeStyles.drawerOverlay}>
          <Pressable style={homeStyles.drawerBackdrop} onPress={() => setIsMenuOpen(false)} />
          <View style={homeStyles.drawerContainer}>
            <View style={homeStyles.drawerHeader}>
              <View style={homeStyles.drawerBrand}>
                <Image
                  source={require('../assets/images/somnia.png')}
                  style={homeStyles.drawerLogo}
                  resizeMode="contain"
                />
              </View>
              <TouchableOpacity
                onPress={() => setIsMenuOpen(false)}
                style={homeStyles.drawerCloseButton}
              >
                <Ionicons name="close-outline" size={24} color="#aaa" />
              </TouchableOpacity>
            </View>

            <View style={homeStyles.drawerProfileSection}>
              <Image
                source={
                  userProfilePic
                    ? { uri: userProfilePic }
                    : require('../assets/images/default-avatar.png')
                }
                style={homeStyles.drawerAvatar}
              />
              <Text style={homeStyles.drawerUserName} numberOfLines={1}>
                {userName || 'SOMNiA User'}
              </Text>
              <Text style={homeStyles.drawerUserEmail} numberOfLines={1}>
                {userEmail || ''}
              </Text>
            </View>

            <View style={homeStyles.drawerDivider} />

            <ScrollView style={homeStyles.drawerNavList} showsVerticalScrollIndicator={false}>
              <TouchableOpacity
                style={homeStyles.drawerNavItem}
                onPress={() => {
                  setIsMenuOpen(false);
                  router.replace({ pathname: '/home', params: { tab: 'home' } });
                }}
              >
                <Ionicons name="home-outline" size={22} color="#a259ff" />
                <Text style={homeStyles.drawerNavText}>Home Dashboard</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={homeStyles.drawerNavItem}
                onPress={() => {
                  setIsMenuOpen(false);
                  router.push('/overview');
                }}
              >
                <Ionicons name="pie-chart-outline" size={22} color="#06d6a0" />
                <Text style={homeStyles.drawerNavText}>Sleep Overview</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={homeStyles.drawerNavItem}
                onPress={() => {
                  setIsMenuOpen(false);
                  router.push('/sleepReports');
                }}
              >
                <Ionicons name="bar-chart-outline" size={22} color="#3b82f6" />
                <Text style={homeStyles.drawerNavText}>Sleep Reports</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={homeStyles.drawerNavItem}
                onPress={() => {
                  setIsMenuOpen(false);
                  router.push('/sleepLog');
                }}
              >
                <Ionicons name="bed-outline" size={22} color="#818cf8" />
                <Text style={homeStyles.drawerNavText}>Sleep Log</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={homeStyles.drawerNavItem}
                onPress={() => {
                  setIsMenuOpen(false);
                  router.push('/sleepGoals');
                }}
              >
                <Ionicons name="moon-outline" size={22} color="#a259ff" />
                <Text style={homeStyles.drawerNavText}>Sleep Goals</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={homeStyles.drawerNavItem}
                onPress={() => {
                  setIsMenuOpen(false);
                  router.push('/academicSchedule' as any);
                }}
              >
                <Ionicons name="calendar-outline" size={22} color="#c084fc" />
                <Text style={homeStyles.drawerNavText}>Scheduler</Text>
              </TouchableOpacity>

              {/* Active Tab: Burnout & Fatigue */}
              <TouchableOpacity
                style={[
                  homeStyles.drawerNavItem,
                  {
                    backgroundColor: 'rgba(251, 191, 36, 0.14)',
                    borderWidth: 1,
                    borderColor: 'rgba(251, 191, 36, 0.4)',
                  },
                ]}
                onPress={() => setIsMenuOpen(false)}
              >
                <Ionicons name="flame" size={22} color="#fbbf24" />
                <Text style={[homeStyles.drawerNavText, { color: '#fbbf24', fontWeight: 'bold' }]}>
                  Burnout & Fatigue
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={homeStyles.drawerNavItem}
                onPress={() => {
                  setIsMenuOpen(false);
                  router.push('/aiAnalysis' as any);
                }}
              >
                <Ionicons name="analytics-outline" size={22} color="#60a5fa" />
                <Text style={homeStyles.drawerNavText}>AI Analysis</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={homeStyles.drawerNavItem}
                onPress={() => {
                  setIsMenuOpen(false);
                  router.replace({ pathname: '/home', params: { tab: 'diary' } });
                }}
              >
                <Ionicons name="book-outline" size={22} color="#43e97b" />
                <Text style={homeStyles.drawerNavText}>Diary</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={homeStyles.drawerNavItem}
                onPress={() => {
                  setIsMenuOpen(false);
                  router.replace({ pathname: '/home', params: { tab: 'recommendations' } });
                }}
              >
                <Ionicons name="bulb-outline" size={22} color="#fbbf24" />
                <Text style={homeStyles.drawerNavText}>Tips</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  pageTitle: { color: '#fff', fontSize: 22, fontWeight: '800' },
  pageSub: { color: '#94a3b8', fontSize: 12, marginTop: 2, marginBottom: 16 },
  card: {
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.09)',
    marginBottom: 16,
  },
  cardHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  cardTitle: { color: '#fff', fontSize: 16, fontWeight: '700' },
  cardSub: { color: '#94a3b8', fontSize: 12 },
  tagPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#111122',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  tagPillActive: { backgroundColor: 'rgba(251, 191, 36, 0.18)', borderColor: '#fbbf24' },
  tagText: { color: '#94a3b8', fontSize: 12, fontWeight: '600' },
  tagTextActive: { color: '#fde68a', fontWeight: '700' },
  fatigueRow: { flexDirection: 'row', gap: 8, marginTop: 6 },
  fatigueBtn: {
    flex: 1,
    backgroundColor: '#111122',
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  fatigueLabel: { color: '#e2e8f0', fontSize: 11, fontWeight: '600', marginTop: 6 },
  querySpeed: { color: '#34d399', fontSize: 11, fontWeight: '600', marginBottom: 10 },
  searchInput: {
    backgroundColor: '#111122',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: '#fff',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    marginBottom: 10,
  },
  filterRow: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  filterPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#111122',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  filterPillActive: { backgroundColor: 'rgba(59, 130, 246, 0.22)', borderColor: '#3b82f6' },
  filterText: { color: '#94a3b8', fontSize: 11, fontWeight: '600' },
  filterTextActive: { color: '#fff', fontWeight: '700' },
  emptyText: { color: '#64748b', textAlign: 'center', marginVertical: 20, fontSize: 13 },
  querySummaryBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#111122',
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginTop: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  querySummaryItem: { flex: 1, alignItems: 'center' },
  querySummaryVal: { color: '#fff', fontSize: 16, fontWeight: '800' },
  querySummaryLbl: { color: '#94a3b8', fontSize: 10, marginTop: 2 },
  querySummaryDivider: { width: 1, height: 26, backgroundColor: 'rgba(255,255,255,0.08)' },
  resultRow: {
    backgroundColor: '#111122',
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
  },
  resultTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  resultDate: { color: '#f1f5f9', fontSize: 14, fontWeight: '700' },
  resultSub: { color: '#cbd5e1', fontSize: 11, marginBottom: 8 },
  progressTrack: {
    height: 5,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.08)',
    overflow: 'hidden',
    marginBottom: 8,
  },
  progressFill: { height: '100%', borderRadius: 3 },
  resultReason: { color: '#94a3b8', fontSize: 11, lineHeight: 16 },
  riskBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  riskBadgeText: { fontSize: 11, fontWeight: '700' },
});
