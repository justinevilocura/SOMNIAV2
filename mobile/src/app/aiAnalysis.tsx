import React, { useState, useEffect } from 'react';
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
  Platform,
  Alert,
  Pressable,
} from 'react-native';
import homeStyles from '../assets/styles/home.styles';
import LinearGradient from 'react-native-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Toast from 'react-native-toast-message';

const backendUrl =
  process.env.EXPO_PUBLIC_API_URL || 'https://somniav2-production.up.railway.app';

type PeriodOption = 7 | 14 | 30;

interface RiskEntry {
  date: string;
  score: number; // 0..1
  percent: number; // 0..100
  days?: number;
}

export default function AiAnalysisScreen() {
  const router = useRouter();

  const [userName, setUserName] = useState('User');
  const [userEmail, setUserEmail] = useState('');
  const [userProfilePic, setUserProfilePic] = useState<string | null>(null);
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  const [selectedPeriod, setSelectedPeriod] = useState<PeriodOption>(7);
  const [nightsWithData, setNightsWithData] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isRunning, setIsRunning] = useState(false);

  const [currentRisk, setCurrentRisk] = useState<number | null>(null); // 0..1
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [showTechDetails, setShowTechDetails] = useState(false);

  const [weekTab, setWeekTab] = useState<'this' | 'last'>('this');
  const [riskHistory, setRiskHistory] = useState<RiskEntry[]>([]);

  useEffect(() => {
    loadInitialData();
  }, [selectedPeriod]);

  const loadInitialData = async () => {
    try {
      setIsLoading(true);
      const token = await AsyncStorage.getItem('token');
      if (!token) {
        setIsLoading(false);
        return;
      }

      // 1. User profile & saved insomnia risk history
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
      }

      // 1b. Fetch saved insomnia risk history from MongoDB (same endpoint as Web SOMNiA)
      try {
        const histRes = await fetch(`${backendUrl}/api/ai/insomnia-risk/history`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const histJson = await histRes.json();
        const rawList = Array.isArray(histJson?.data)
          ? histJson.data
          : Array.isArray(histJson?.history)
          ? histJson.history
          : Array.isArray(histJson)
          ? histJson
          : [];
        if (rawList.length > 0) {
          const sorted = [...rawList].sort(
            (a: any, b: any) =>
              new Date(b.createdAt || b.date || 0).getTime() -
              new Date(a.createdAt || a.date || 0).getTime()
          );
          const mapped: RiskEntry[] = sorted.map((s: any) => {
            const raw =
              typeof s.risk === 'number'
                ? s.risk
                : typeof s.score === 'number'
                ? s.score
                : Number(s.riskScore ?? 0);
            const norm = raw > 1 ? raw / 100 : raw;
            return {
              date: s.createdAt || s.date || new Date().toISOString(),
              score: norm,
              percent: Math.round(norm * 100),
              days: s.windowDays || 14,
            };
          });
          setRiskHistory(mapped);
          setCurrentRisk(mapped[0].score);
          setLastUpdated(mapped[0].date);
        }
      } catch {
        // ignore history fetch errors
      }

      // 2. Sleep sessions count for selectedPeriod
      const sleepRes = await fetch(`${backendUrl}/api/sleepSession/history`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const sleepJson = await sleepRes.json();
      const rawSessions = sleepJson?.data?.sessions || sleepJson?.sleepSessions || sleepJson?.sessions || [];
      const sessions: any[] = Array.isArray(rawSessions) ? rawSessions : [];

      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - (selectedPeriod - 1));
      cutoff.setHours(0, 0, 0, 0);

      const uniqueDays = new Set<string>();
      sessions.forEach((s) => {
        const d = new Date(s.endTime || s.startTime || s.createdAt);
        if (!isNaN(d.getTime()) && d >= cutoff) {
          uniqueDays.add(d.toDateString());
        }
      });

      // Also include local manual sleep logs
      try {
        const storedLogs = await AsyncStorage.getItem('sleepLogs');
        if (storedLogs) {
          const parsed = JSON.parse(storedLogs);
          if (Array.isArray(parsed)) {
            parsed.forEach((l: any) => {
              const d = new Date(l.date || l.bedtime);
              if (!isNaN(d.getTime()) && d >= cutoff) {
                uniqueDays.add(d.toDateString());
              }
            });
          }
        }
      } catch {
        // ignore local storage errors
      }

      setNightsWithData(Math.min(selectedPeriod, uniqueDays.size));
    } catch (err) {
      console.log('Error loading AI analysis:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleRunPrediction = async () => {
    if (nightsWithData < selectedPeriod) {
      Alert.alert(
        'Insufficient Data',
        `You need ${selectedPeriod} nights of sleep data for a ${selectedPeriod}-day analysis. Currently you have ${nightsWithData} of ${selectedPeriod} nights.`
      );
      return;
    }

    try {
      setIsRunning(true);
      const token = await AsyncStorage.getItem('token');
      if (!token) return;

      const res = await fetch(`${backendUrl}/api/ai/insomnia-risk`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ days: selectedPeriod }),
      });
      const json = await res.json();
      if (
        json.success ||
        typeof json?.data?.risk === 'number' ||
        typeof json.riskScore === 'number' ||
        typeof json.score === 'number'
      ) {
        const raw = Number(
          json?.data?.risk ?? json?.risk ?? json?.riskScore ?? json?.score ?? 0
        );
        const norm = raw > 1 ? raw / 100 : raw;
        const nowIso = new Date().toISOString();
        setCurrentRisk(norm);
        setLastUpdated(nowIso);
        setRiskHistory((prev) => [
          {
            date: nowIso,
            score: norm,
            percent: Math.round(norm * 100),
            days: selectedPeriod,
          },
          ...prev,
        ]);
        Toast.show({
          type: 'success',
          text1: 'AI Prediction Complete',
          text2: `Estimated insomnia risk: ${Math.round(norm * 100)}%`,
        });
      } else {
        Alert.alert('Prediction Failed', json.message || 'Could not compute insomnia risk.');
      }
    } catch {
      Alert.alert('Error', 'Network error while running AI prediction.');
    } finally {
      setIsRunning(false);
    }
  };

  const formatPeriodRange = (days: number) => {
    const end = new Date();
    const start = new Date();
    start.setDate(end.getDate() - (days - 1));
    const fmt = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    return `${fmt(start)} – ${fmt(end)}`;
  };

  const riskPercent = currentRisk !== null ? Math.round(currentRisk * 100) : 0;
  const riskCategory =
    riskPercent < 33 ? 'Low' : riskPercent < 66 ? 'Moderate' : 'High';
  const riskBadgeBg =
    riskCategory === 'Low'
      ? 'rgba(16, 185, 129, 0.2)'
      : riskCategory === 'Moderate'
      ? 'rgba(245, 158, 11, 0.2)'
      : 'rgba(239, 68, 68, 0.2)';
  const riskBadgeColor =
    riskCategory === 'Low' ? '#34d399' : riskCategory === 'Moderate' ? '#fbbf24' : '#f87171';

  // Build 7-day history for This Week / Last Week
  const buildWeekBars = () => {
    const today = new Date();
    const offsetDays = weekTab === 'this' ? 0 : 7;
    const days: { label: string; dateStr: string; percent: number | null; days?: number }[] = [];

    for (let i = 6; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - offsetDays - i);
      const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      const dateStr = d.toDateString();
      const match = riskHistory.find((r) => new Date(r.date).toDateString() === dateStr);
      days.push({ label, dateStr, percent: match ? match.percent : null, days: match?.days });
    }
    return days;
  };

  const weekBars = buildWeekBars();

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
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.pageTitle}>Insomnia Risk (AI)</Text>

        {/* Analysis Period Selector */}
        <Text style={styles.sectionLabel}>Analysis period</Text>
        <View style={styles.periodRow}>
          {(
            [
              { days: 7 as PeriodOption, sub: 'Short-term' },
              { days: 14 as PeriodOption, sub: 'Mid-term' },
              { days: 30 as PeriodOption, sub: 'Long-term' },
            ]
          ).map((item) => {
            const active = selectedPeriod === item.days;
            return (
              <TouchableOpacity
                key={item.days}
                style={[styles.periodCard, active && styles.periodCardActive]}
                onPress={() => setSelectedPeriod(item.days)}
                activeOpacity={0.75}
              >
                <Text style={styles.periodDays}>{item.days} Days</Text>
                <Text style={styles.periodSub}>{item.sub}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={styles.dataCountRow}>
          <Ionicons name="time-outline" size={14} color="#94a3b8" />
          <Text style={styles.dataCountText}>
            Using <Text style={{ color: '#e2e8f0', fontWeight: '700' }}>{formatPeriodRange(selectedPeriod)}</Text> ·{' '}
            <Text style={{ color: '#e2e8f0', fontWeight: '700' }}>
              {nightsWithData} of {selectedPeriod}
            </Text>{' '}
            nights have data
          </Text>
        </View>

        {/* Current Risk Card */}
        <View style={styles.riskCard}>
          <Text style={styles.riskEyebrow}>YOUR INSOMNIA RISK TODAY</Text>

          {isLoading ? (
            <ActivityIndicator size="large" color="#3b82f6" style={{ marginVertical: 32 }} />
          ) : currentRisk === null ? (
            <Text style={styles.noRiskText}>
              No prediction yet. Tap the button below to analyze your sleep data.
            </Text>
          ) : (
            <>
              <Text style={styles.riskPercentText}>{riskPercent}%</Text>
              <View style={[styles.riskBadge, { backgroundColor: riskBadgeBg }]}>
                <Text style={[styles.riskBadgeText, { color: riskBadgeColor }]}>
                  {riskCategory} risk
                </Text>
              </View>

              {/* 3-Segment Risk Scale */}
              <View style={styles.scaleWrap}>
                <View style={styles.scaleBarRow}>
                  <View style={[styles.scaleSeg, { backgroundColor: '#2dd4bf' }]} />
                  <View style={[styles.scaleSeg, { backgroundColor: '#facc15' }]} />
                  <View style={[styles.scaleSeg, { backgroundColor: '#fb7185' }]} />
                </View>
                <View
                  style={[
                    styles.scaleDot,
                    { left: `${Math.min(96, Math.max(2, riskPercent))}%` },
                  ]}
                />
                <View style={styles.scaleLabelsRow}>
                  <View style={styles.scaleLabelCol}>
                    <Text style={styles.scaleLabelTitle}>Low</Text>
                    <Text style={styles.scaleLabelSub}>0–33%</Text>
                  </View>
                  <View style={styles.scaleLabelCol}>
                    <Text style={styles.scaleLabelTitle}>Moderate</Text>
                    <Text style={styles.scaleLabelSub}>33–66%</Text>
                  </View>
                  <View style={styles.scaleLabelCol}>
                    <Text style={styles.scaleLabelTitle}>High</Text>
                    <Text style={styles.scaleLabelSub}>66–100%</Text>
                  </View>
                </View>
              </View>

              <Text style={styles.riskSummary}>
                Based on your last {selectedPeriod} nights of wearable data, the model estimates a{' '}
                {riskCategory.toLowerCase()} chance of insomnia right now.
              </Text>
            </>
          )}
        </View>

        {/* Run AI Prediction Button */}
        <TouchableOpacity
          style={[styles.runButton, isRunning && { opacity: 0.7 }]}
          onPress={handleRunPrediction}
          disabled={isRunning}
          activeOpacity={0.85}
        >
          {isRunning ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.runButtonText}>
              {currentRisk !== null ? 'Run AI Prediction Again' : 'Run AI Prediction'}
            </Text>
          )}
        </TouchableOpacity>

        {lastUpdated && (
          <Text style={styles.lastUpdatedText}>
            Last updated{' '}
            {new Date(lastUpdated).toLocaleDateString('en-US', {
              month: 'short',
              day: 'numeric',
            })}
            ,{' '}
            {new Date(lastUpdated).toLocaleTimeString('en-US', {
              hour: 'numeric',
              minute: '2-digit',
            })}{' '}
            · saved
          </Text>
        )}

        {/* Technical Details */}
        {currentRisk !== null && (
          <TouchableOpacity
            style={styles.techRow}
            onPress={() => setShowTechDetails(!showTechDetails)}
            activeOpacity={0.7}
          >
            <Text style={styles.techLabel}>Technical details</Text>
            <Text style={styles.techValue}>
              Raw score {currentRisk.toFixed(3)} (0–1) {showTechDetails ? '▴' : '▾'}
            </Text>
          </TouchableOpacity>
        )}
        {showTechDetails && currentRisk !== null && (
          <Text style={styles.techExpanded}>
            Model output probability: {currentRisk.toFixed(4)} • Window: {selectedPeriod} days •
            Nights analyzed: {nightsWithData}
          </Text>
        )}

        <Text style={styles.disclaimer}>
          This is an estimate from your wearable data, not a medical diagnosis. If poor sleep is
          affecting your days, talk to a doctor.
        </Text>

        {/* Your Risk This Week Card */}
        <View style={styles.historyCard}>
          <Text style={styles.historyTitle}>
            {weekTab === 'this' ? 'Your risk this week' : 'Your risk last week'}
          </Text>
          <Text style={styles.historySubtitle}>
            {formatPeriodRange(7)} · One bar per day, using your latest prediction that day
          </Text>

          <View style={styles.weekToggleRow}>
            <TouchableOpacity
              style={[styles.weekToggleBtn, weekTab === 'this' && styles.weekToggleBtnActive]}
              onPress={() => setWeekTab('this')}
            >
              <Text
                style={[
                  styles.weekToggleText,
                  weekTab === 'this' && styles.weekToggleTextActive,
                ]}
              >
                This Week
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.weekToggleBtn, weekTab === 'last' && styles.weekToggleBtnActive]}
              onPress={() => setWeekTab('last')}
            >
              <Text
                style={[
                  styles.weekToggleText,
                  weekTab === 'last' && styles.weekToggleTextActive,
                ]}
              >
                Last Week
              </Text>
            </TouchableOpacity>
          </View>

          <Text style={[styles.thresholdLabel, { marginBottom: 12 }]}>Moderate starts at 33%</Text>

          {/* 7-day bars */}
          <View style={styles.barsRow}>
            {weekBars.map((b, idx) => {
              const val = b.percent ?? 0;
              const barColor =
                val >= 66 ? '#fb7185' : val >= 33 ? '#facc15' : '#2dd4bf';
              return (
                <View key={idx} style={styles.barCol}>
                  <View style={styles.barTrack}>
                    {b.percent !== null && (
                      <View
                        style={[
                          styles.barFill,
                          {
                            height: `${Math.max(8, val)}%`,
                            backgroundColor: barColor,
                          },
                        ]}
                      />
                    )}
                  </View>
                  <Text style={styles.barDate}>{b.label}</Text>
                  <Text style={styles.barPct}>{b.percent !== null ? `${b.percent}%` : '—'}</Text>
                </View>
              );
            })}
          </View>

          {/* Daily List */}
          <View style={{ marginTop: 14 }}>
            <View style={[styles.historyRow, { borderTopWidth: 0, paddingVertical: 8 }]}>
              <Text style={{ color: '#64748b', fontSize: 10, fontWeight: '700', flex: 1 }}>Date</Text>
              <Text style={{ color: '#64748b', fontSize: 10, fontWeight: '700', flex: 0.8, textAlign: 'center' }}>Days</Text>
              <Text style={{ color: '#64748b', fontSize: 10, fontWeight: '700', flex: 1.7, textAlign: 'center' }}>Analysis Period</Text>
              <Text style={{ color: '#64748b', fontSize: 10, fontWeight: '700', flex: 1.1, textAlign: 'center' }}>Level</Text>
              <Text style={{ color: '#64748b', fontSize: 10, fontWeight: '700', flex: 0.7, textAlign: 'right' }}>%</Text>
            </View>
            {[...weekBars].reverse().map((b, idx) => {
              const val = b.percent;
              const cat =
                val === null ? '—' : val < 33 ? 'Low' : val < 66 ? 'Moderate' : 'High';
              const catBg =
                cat === 'Low'
                  ? 'rgba(16, 185, 129, 0.2)'
                  : cat === 'Moderate'
                  ? 'rgba(245, 158, 11, 0.2)'
                  : cat === 'High'
                  ? 'rgba(239, 68, 68, 0.2)'
                  : 'rgba(148, 163, 184, 0.15)';
              const catColor =
                cat === 'Low'
                  ? '#34d399'
                  : cat === 'Moderate'
                  ? '#fbbf24'
                  : cat === 'High'
                  ? '#f87171'
                  : '#94a3b8';

              const usedDays = b.days || 14;
              const periodStr = (() => {
                if (val === null) return '—';
                const endD = new Date(b.dateStr);
                const startD = new Date(endD);
                startD.setDate(endD.getDate() - (usedDays - 1));
                const fmt = (dt: Date) =>
                  dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
                return `${fmt(startD)} – ${fmt(endD)}`;
              })();

              return (
                <View key={idx} style={styles.historyRow}>
                  <Text style={[styles.historyRowDate, { flex: 1, fontSize: 11 }]} numberOfLines={1}>
                    {b.label}
                  </Text>
                  <Text style={{ color: '#cbd5e1', fontSize: 11, flex: 0.8, textAlign: 'center' }} numberOfLines={1}>
                    {val !== null ? `${usedDays}d` : '—'}
                  </Text>
                  <Text style={{ color: '#94a3b8', fontSize: 10, flex: 1.7, textAlign: 'center' }} numberOfLines={1}>
                    {periodStr}
                  </Text>
                  <View style={{ flex: 1.1, alignItems: 'center' }}>
                    <View style={[styles.historyBadge, { backgroundColor: catBg }]}>
                      <Text style={[styles.historyBadgeText, { color: catColor, fontSize: 10 }]}>
                        {cat}
                      </Text>
                    </View>
                  </View>
                  <Text style={[styles.historyRowPct, { flex: 0.7, width: undefined, fontSize: 12 }]}>
                    {val !== null ? `${val}%` : '—'}
                  </Text>
                </View>
              );
            })}
          </View>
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
          <Pressable
            style={homeStyles.drawerBackdrop}
            onPress={() => setIsMenuOpen(false)}
          />
          <View style={homeStyles.drawerContainer}>
            {/* Drawer Header */}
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

            {/* User Profile Info in Drawer */}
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

            {/* Menu Items */}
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

              <TouchableOpacity
                style={homeStyles.drawerNavItem}
                onPress={() => {
                  setIsMenuOpen(false);
                  router.push('/burnoutEngine' as any);
                }}
              >
                <Ionicons name="flame-outline" size={22} color="#fbbf24" />
                <Text style={homeStyles.drawerNavText}>Burnout & Fatigue</Text>
              </TouchableOpacity>

              {/* Active Tab: AI Analysis */}
              <TouchableOpacity
                style={[
                  homeStyles.drawerNavItem,
                  {
                    backgroundColor: 'rgba(96, 165, 250, 0.12)',
                    borderWidth: 1,
                    borderColor: 'rgba(96, 165, 250, 0.35)',
                  },
                ]}
                onPress={() => setIsMenuOpen(false)}
              >
                <Ionicons name="analytics" size={22} color="#60a5fa" />
                <Text style={[homeStyles.drawerNavText, { color: '#60a5fa', fontWeight: 'bold' }]}>
                  AI Analysis
                </Text>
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
  container: { flex: 1 },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: Platform.OS === 'android' ? 42 : 54,
    paddingHorizontal: 18,
    paddingBottom: 14,
  },
  menuButton: { padding: 6 },
  userInfoRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: { width: 38, height: 38, borderRadius: 19 },
  avatarPlaceholder: {
    backgroundColor: '#25233d',
    alignItems: 'center',
    justifyContent: 'center',
  },
  welcomeLabel: { color: '#94a3b8', fontSize: 11 },
  userName: { color: '#ffffff', fontSize: 15, fontWeight: '700' },
  headerActions: { flexDirection: 'row', gap: 10 },
  iconBtn: { padding: 6 },
  scrollContent: { padding: 18, paddingBottom: 40 },
  pageTitle: {
    color: '#ffffff',
    fontSize: 22,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 18,
  },
  sectionLabel: { color: '#e2e8f0', fontSize: 13, fontWeight: '700', marginBottom: 10 },
  periodRow: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  periodCard: {
    flex: 1,
    backgroundColor: '#18192e',
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  periodCardActive: {
    backgroundColor: 'rgba(59, 130, 246, 0.16)',
    borderColor: '#3b82f6',
  },
  periodDays: { color: '#ffffff', fontSize: 15, fontWeight: '800' },
  periodSub: { color: '#94a3b8', fontSize: 11, marginTop: 2 },
  dataCountRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 16 },
  dataCountText: { color: '#94a3b8', fontSize: 12 },
  riskCard: {
    backgroundColor: '#14172b',
    borderRadius: 18,
    padding: 20,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    marginBottom: 16,
  },
  riskEyebrow: { color: '#94a3b8', fontSize: 11, fontWeight: '700', letterSpacing: 0.8 },
  noRiskText: { color: '#94a3b8', fontSize: 13, textAlign: 'center', marginVertical: 24 },
  riskPercentText: { color: '#ffffff', fontSize: 52, fontWeight: '900', marginTop: 6 },
  riskBadge: { paddingHorizontal: 14, paddingVertical: 5, borderRadius: 999, marginTop: 4 },
  riskBadgeText: { fontSize: 12, fontWeight: '700' },
  scaleWrap: { width: '100%', marginTop: 20, position: 'relative' },
  scaleBarRow: { flexDirection: 'row', gap: 4, height: 8, borderRadius: 4, overflow: 'hidden' },
  scaleSeg: { flex: 1, borderRadius: 4 },
  scaleDot: {
    position: 'absolute',
    top: -3,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#ffffff',
    borderWidth: 2,
    borderColor: '#0f0e1a',
    marginLeft: -7,
  },
  scaleLabelsRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 },
  scaleLabelCol: { flex: 1, alignItems: 'center' },
  scaleLabelTitle: { color: '#cbd5e1', fontSize: 11, fontWeight: '600' },
  scaleLabelSub: { color: '#64748b', fontSize: 10 },
  riskSummary: {
    color: '#cbd5e1',
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
    marginTop: 16,
  },
  runButton: {
    backgroundColor: '#2563eb',
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: 'center',
    marginBottom: 10,
  },
  runButtonText: { color: '#ffffff', fontSize: 15, fontWeight: '700' },
  lastUpdatedText: { color: '#94a3b8', fontSize: 11, textAlign: 'center', marginBottom: 14 },
  techRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.08)',
  },
  techLabel: { color: '#cbd5e1', fontSize: 12, fontWeight: '600' },
  techValue: { color: '#94a3b8', fontSize: 12 },
  techExpanded: { color: '#64748b', fontSize: 11, marginBottom: 10 },
  disclaimer: {
    color: '#64748b',
    fontSize: 11,
    textAlign: 'center',
    lineHeight: 16,
    marginTop: 6,
    marginBottom: 20,
  },
  historyCard: {
    backgroundColor: '#14172b',
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  historyTitle: { color: '#ffffff', fontSize: 17, fontWeight: '800', marginBottom: 4 },
  historySubtitle: { color: '#94a3b8', fontSize: 12, marginBottom: 14 },
  weekToggleRow: {
    flexDirection: 'row',
    backgroundColor: '#0f1120',
    borderRadius: 12,
    padding: 4,
    marginBottom: 16,
  },
  weekToggleBtn: { flex: 1, paddingVertical: 9, borderRadius: 9, alignItems: 'center' },
  weekToggleBtnActive: { backgroundColor: '#2563eb' },
  weekToggleText: { color: '#94a3b8', fontSize: 13, fontWeight: '600' },
  weekToggleTextActive: { color: '#ffffff', fontWeight: '700' },
  thresholdLabel: { color: '#f59e0b', fontSize: 10, textAlign: 'right', marginBottom: 4 },
  thresholdLine: {
    borderBottomWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(245, 158, 11, 0.5)',
    marginBottom: 12,
  },
  barsRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  barCol: { flex: 1, alignItems: 'center' },
  barTrack: {
    height: 70,
    width: 24,
    justifyContent: 'flex-end',
    alignItems: 'center',
    marginBottom: 6,
  },
  barFill: { width: 22, borderRadius: 5 },
  barDate: { color: '#cbd5e1', fontSize: 10, fontWeight: '600' },
  barPct: { color: '#94a3b8', fontSize: 10, marginTop: 2 },
  historyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.06)',
  },
  historyRowDate: { color: '#e2e8f0', fontSize: 13, fontWeight: '700' },
  historyBadge: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999 },
  historyBadgeText: { fontSize: 11, fontWeight: '700' },
  historyRowPct: { color: '#ffffff', fontSize: 14, fontWeight: '800', width: 38, textAlign: 'right' },
  drawerOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    flexDirection: 'row',
  },
  drawerContainer: {
    width: '72%',
    backgroundColor: '#141428',
    paddingTop: 60,
    paddingHorizontal: 18,
  },
  drawerTitle: { color: '#ffffff', fontSize: 22, fontWeight: '900', marginBottom: 24 },
  drawerNavItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 13,
    paddingHorizontal: 14,
    borderRadius: 12,
    marginBottom: 6,
  },
  drawerNavText: { color: '#e2e8f0', fontSize: 15, fontWeight: '600' },
});
