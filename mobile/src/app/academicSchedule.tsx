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
  Pressable,
  TextInput,
  Alert,
  Platform,
} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import DateTimePicker from '@react-native-community/datetimepicker';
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

type TaskType = 'Work' | 'School' | 'Meeting' | 'Appointment' | 'Exercise' | 'Other';
type TaskIntensity = 'Light' | 'Moderate' | 'Intense';
type RepeatOption = 'Does not repeat' | 'Daily' | 'Weekdays' | 'Weekly';

interface ScheduleBlock {
  id: string;
  title: string;
  type: TaskType;
  dateStr: string; // toDateString()
  startTimeStr: string;
  endTimeStr: string;
  period: 'Morning' | 'Afternoon' | 'Evening';
  intensity: TaskIntensity;
  repeat: RepeatOption;
  location?: string;
  notes?: string;
}

const TASK_TYPES: TaskType[] = ['Work', 'School', 'Meeting', 'Appointment', 'Exercise', 'Other'];
const REPEAT_OPTIONS: RepeatOption[] = ['Does not repeat', 'Daily', 'Weekdays', 'Weekly'];

const formatShortDate = (d: Date) =>
  d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

const formatTime12h = (d: Date) =>
  d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

export default function SchedulerScreen() {
  const router = useRouter();

  const [userName, setUserName] = useState('User');
  const [userEmail, setUserEmail] = useState('');
  const [userProfilePic, setUserProfilePic] = useState<string | null>(null);
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  const [isLoading, setIsLoading] = useState(true);
  const [targetHours, setTargetHours] = useState(8);
  const [avgSleepHours, setAvgSleepHours] = useState(0);
  const [sleepDebtHours, setSleepDebtHours] = useState(0);
  const [latestStress, setLatestStress] = useState<'Low' | 'Moderate' | 'High'>('Moderate');

  const [selectedDay, setSelectedDay] = useState<Date>(() => new Date());
  const [blocks, setBlocks] = useState<ScheduleBlock[]>([]);

  // Add / Edit schedule modal state
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingBlockId, setEditingBlockId] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [newType, setNewType] = useState<TaskType>('Work');
  const [newDate, setNewDate] = useState<Date>(() => new Date());
  const [newStartTime, setNewStartTime] = useState<Date>(() => {
    const d = new Date();
    d.setHours(9, 0, 0, 0);
    return d;
  });
  const [newEndTime, setNewEndTime] = useState<Date>(() => {
    const d = new Date();
    d.setHours(10, 30, 0, 0);
    return d;
  });
  const [newIntensity, setNewIntensity] = useState<TaskIntensity>('Intense');
  const [newRepeat, setNewRepeat] = useState<RepeatOption>('Does not repeat');
  const [newLocation, setNewLocation] = useState('');
  const [newNotes, setNewNotes] = useState('');

  const [pickerMode, setPickerMode] = useState<'date' | 'start' | 'end' | null>(null);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      setIsLoading(true);

      const savedBlocks = await AsyncStorage.getItem('academicScheduleBlocks');
      if (savedBlocks) {
        const parsed = JSON.parse(savedBlocks);
        if (Array.isArray(parsed)) {
          setBlocks(parsed);
        }
      }

      let localLogs: any[] = [];
      const logsStr = await AsyncStorage.getItem('sleepLogs');
      if (logsStr) {
        const logs = JSON.parse(logsStr);
        if (Array.isArray(logs)) {
          localLogs = logs;
          if (logs.length > 0 && logs[0]?.stressLevel) {
            setLatestStress(logs[0].stressLevel);
          }
        }
      }

      const token = await AsyncStorage.getItem('token');
      if (!token) {
        setIsLoading(false);
        return;
      }

      let userTarget = 8;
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
        userTarget = getRecommendedTargetHours(
          userJson.userData.age,
          userJson.userData.birthdate
        );
        setTargetHours(userTarget);
      }

      try {
        const dbLogsRes = await fetch(`${backendUrl}/api/sleep-log`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const dbLogsJson = await dbLogsRes.json();
        if (dbLogsJson?.success && Array.isArray(dbLogsJson.data) && dbLogsJson.data.length > 0) {
          if (dbLogsJson.data[0]?.stressLevel) {
            setLatestStress(dbLogsJson.data[0].stressLevel);
          }
          if (localLogs.length === 0) localLogs = dbLogsJson.data;
        }
      } catch {
        // ignore if offline
      }

      const sleepRes = await fetch(`${backendUrl}/api/sleepSession/history`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const sleepJson = await sleepRes.json();
      const rawSessions =
        sleepJson?.data?.sessions || sleepJson?.sleepSessions || sleepJson?.sessions || [];
      const sessions: any[] = Array.isArray(rawSessions) ? rawSessions : [];

      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - 6);
      cutoff.setHours(0, 0, 0, 0);

      const dayTotals: Record<string, number> = {};
      sessions.forEach((s) => {
        const start = new Date(s.startTime);
        const end = new Date(s.endTime || s.startTime);
        if (!isNaN(end.getTime()) && end >= cutoff) {
          let netMs = Math.max(0, end.getTime() - start.getTime());
          if (Array.isArray(s.stages) && s.stages.length > 0) {
            let stageMs = 0;
            s.stages.forEach((st: any) => {
              if (
                st.stage !== 1 &&
                st.stage !== 3 &&
                st.stage !== 'AWAKE' &&
                st.stage !== 'OUT_OF_BED'
              ) {
                stageMs += Math.max(
                  0,
                  new Date(st.endTime).getTime() - new Date(st.startTime).getTime()
                );
              }
            });
            if (stageMs > 0) netMs = stageMs;
          }
          const key = end.toDateString();
          dayTotals[key] = (dayTotals[key] || 0) + netMs / (1000 * 60 * 60);
        }
      });

      localLogs.forEach((l) => {
        const d = new Date(l.date || l.wakeTime || l.bedtime);
        if (!isNaN(d.getTime()) && d >= cutoff) {
          const key = d.toDateString();
          if (!dayTotals[key] && typeof l.totalDurationMinutes === 'number') {
            dayTotals[key] = l.totalDurationMinutes / 60;
          }
        }
      });

      const dayValues = Object.values(dayTotals).filter((h) => h > 0 && h < 18);
      if (dayValues.length > 0) {
        const avg = dayValues.reduce((a, b) => a + b, 0) / dayValues.length;
        const debt = dayValues.reduce((acc, h) => acc + Math.max(0, userTarget - h), 0);
        setAvgSleepHours(Math.round(avg * 10) / 10);
        setSleepDebtHours(Math.round(debt * 10) / 10);
      }
    } catch (err) {
      console.log('Error loading scheduler:', err);
    } finally {
      setIsLoading(false);
    }
  };

  // Build Sunday-Saturday week strip around selectedDay
  const weekDays = (() => {
    const startOfWeek = new Date(selectedDay);
    startOfWeek.setDate(selectedDay.getDate() - selectedDay.getDay());
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(startOfWeek);
      d.setDate(startOfWeek.getDate() + i);
      return d;
    });
  })();

  const blockMatchesDay = (block: ScheduleBlock, targetDay: Date) => {
    const tStr = targetDay.toDateString();
    if (block.dateStr === tStr) return true;
    const orig = new Date(block.dateStr);
    if (isNaN(orig.getTime()) || targetDay < new Date(orig.toDateString())) return false;
    if (block.repeat === 'Daily') return true;
    if (block.repeat === 'Weekdays') {
      const dow = targetDay.getDay();
      return dow >= 1 && dow <= 5;
    }
    if (block.repeat === 'Weekly') {
      return targetDay.getDay() === orig.getDay();
    }
    return false;
  };

  const dayBlocks = blocks.filter((b) => blockMatchesDay(b, selectedDay));

  const computeBaseCapacity = () => {
    const debtPenalty = Math.min(50, sleepDebtHours * 6.5);
    const stressPenalty = latestStress === 'High' ? 18 : latestStress === 'Moderate' ? 8 : 0;
    return Math.max(15, Math.min(100, Math.round(100 - debtPenalty - stressPenalty)));
  };

  const baseCapacity = computeBaseCapacity();

  const evaluateBlock = (block: ScheduleBlock) => {
    const periodBonus = block.period === 'Morning' ? 6 : block.period === 'Afternoon' ? -8 : -4;
    const intensityPenalty =
      block.intensity === 'Intense' ? 8 : block.intensity === 'Moderate' ? 3 : 0;
    const score = Math.max(10, Math.min(100, baseCapacity + periodBonus - intensityPenalty));

    if (score >= 75) {
      return {
        score,
        status: 'High Capacity',
        color: '#34d399',
        bg: 'rgba(16, 185, 129, 0.16)',
        advice: 'Optimal window for focused work or demanding tasks.',
      };
    }
    if (score >= 50) {
      return {
        score,
        status: 'Moderate Capacity',
        color: '#fbbf24',
        bg: 'rgba(245, 158, 11, 0.16)',
        advice: 'Manageable focus. Take a short 10-min break during this block.',
      };
    }
    return {
      score,
      status: 'Fatigue Risk',
      color: '#f87171',
      bg: 'rgba(239, 68, 68, 0.16)',
      advice: 'Elevated sleep debt may reduce focus. Prioritize rest or lighter tasks.',
    };
  };

  const openAddModal = () => {
    setEditingBlockId(null);
    setNewTitle('');
    setNewType('Work');
    setNewDate(new Date(selectedDay));
    const defStart = new Date();
    defStart.setHours(9, 0, 0, 0);
    const defEnd = new Date();
    defEnd.setHours(10, 30, 0, 0);
    setNewStartTime(defStart);
    setNewEndTime(defEnd);
    setNewIntensity('Intense');
    setNewRepeat('Does not repeat');
    setNewLocation('');
    setNewNotes('');
    setIsAddModalOpen(true);
  };

  const openEditModal = (block: ScheduleBlock) => {
    setEditingBlockId(block.id);
    setNewTitle(block.title);
    setNewType(block.type);
    const parsedDate = new Date(block.dateStr);
    setNewDate(!isNaN(parsedDate.getTime()) ? parsedDate : new Date(selectedDay));

    const parseTimeToDate = (tStr: string, fallbackH: number, fallbackM: number) => {
      const d = new Date();
      const match = tStr.match(/(\d+):(\d+)\s*(AM|PM)/i);
      if (match) {
        let h = parseInt(match[1], 10);
        const m = parseInt(match[2], 10);
        const ampm = match[3].toUpperCase();
        if (ampm === 'PM' && h !== 12) h += 12;
        if (ampm === 'AM' && h === 12) h = 0;
        d.setHours(h, m, 0, 0);
      } else {
        d.setHours(fallbackH, fallbackM, 0, 0);
      }
      return d;
    };

    setNewStartTime(parseTimeToDate(block.startTimeStr, 9, 0));
    setNewEndTime(parseTimeToDate(block.endTimeStr, 10, 30));
    setNewIntensity(block.intensity);
    setNewRepeat(block.repeat);
    setNewLocation(block.location || '');
    setNewNotes(block.notes || '');
    setIsAddModalOpen(true);
  };

  const handleSaveBlock = async () => {
    if (!newTitle.trim()) {
      Alert.alert('Missing Title', 'Please enter what the event is.');
      return;
    }
    const hour = newStartTime.getHours();
    const period: 'Morning' | 'Afternoon' | 'Evening' =
      hour < 12 ? 'Morning' : hour < 17 ? 'Afternoon' : 'Evening';

    const blockData: ScheduleBlock = {
      id: editingBlockId || Date.now().toString(),
      title: newTitle.trim(),
      type: newType,
      dateStr: newDate.toDateString(),
      startTimeStr: formatTime12h(newStartTime),
      endTimeStr: formatTime12h(newEndTime),
      period,
      intensity: newIntensity,
      repeat: newRepeat,
      location: newLocation.trim() || undefined,
      notes: newNotes.trim() || undefined,
    };

    const updated = editingBlockId
      ? blocks.map((b) => (b.id === editingBlockId ? blockData : b))
      : [...blocks, blockData];

    setBlocks(updated);
    await AsyncStorage.setItem('academicScheduleBlocks', JSON.stringify(updated));
    setEditingBlockId(null);
    setNewTitle('');
    setNewLocation('');
    setNewNotes('');
    setIsAddModalOpen(false);
  };

  const handleDeleteBlock = async (id: string) => {
    const updated = blocks.filter((b) => b.id !== id);
    setBlocks(updated);
    await AsyncStorage.setItem('academicScheduleBlocks', JSON.stringify(updated));
  };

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
        contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 20, paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Header Row: Scheduler + Selected Date Pill */}
        <View style={styles.titleRow}>
          <Text style={styles.pageTitle}>Scheduler</Text>
          <View style={styles.datePill}>
            <Text style={styles.datePillText}>{formatShortDate(selectedDay)}</Text>
          </View>
        </View>

        {/* 7-Day Calendar Strip */}
        <View style={styles.weekStrip}>
          {weekDays.map((d) => {
            const isSelected = d.toDateString() === selectedDay.toDateString();
            const hasEvents = blocks.some((b) => blockMatchesDay(b, d));
            const dayName = d.toLocaleDateString('en-US', { weekday: 'short' });
            const dayNum = d.getDate();

            return (
              <TouchableOpacity
                key={d.toDateString()}
                style={[styles.dayCard, isSelected && styles.dayCardSelected]}
                onPress={() => setSelectedDay(d)}
                activeOpacity={0.75}
              >
                <Text style={[styles.dayName, isSelected && styles.dayNameSelected]}>
                  {dayName}
                </Text>
                <Text style={[styles.dayNum, isSelected && styles.dayNumSelected]}>
                  {dayNum}
                </Text>
                <View
                  style={[
                    styles.dayDot,
                    { backgroundColor: hasEvents ? '#a855f7' : 'transparent' },
                  ]}
                />
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Sleep Debt & Cognitive Capacity Summary Card */}
        <View style={styles.summaryCard}>
          {isLoading ? (
            <ActivityIndicator size="large" color="#a855f7" style={{ marginVertical: 24 }} />
          ) : (
            <>
              <View style={styles.metricsRow}>
                <View style={styles.metricBox}>
                  <Text style={styles.metricLabel}>7-Day Sleep Debt</Text>
                  <Text
                    style={[
                      styles.metricVal,
                      { color: sleepDebtHours > 4 ? '#f87171' : '#34d399' },
                    ]}
                  >
                    {sleepDebtHours}h
                  </Text>
                  <Text style={styles.metricSub}>Target: {targetHours}h / night</Text>
                </View>
                <View style={styles.metricDivider} />
                <View style={styles.metricBox}>
                  <Text style={styles.metricLabel}>Cognitive Capacity</Text>
                  <Text
                    style={[
                      styles.metricVal,
                      {
                        color:
                          baseCapacity >= 75
                            ? '#34d399'
                            : baseCapacity >= 50
                              ? '#fbbf24'
                              : '#f87171',
                      },
                    ]}
                  >
                    {baseCapacity}%
                  </Text>
                  <Text style={styles.metricSub}>
                    Avg Sleep: {avgSleepHours > 0 ? `${avgSleepHours}h` : '—'} • Stress:{' '}
                    {latestStress}
                  </Text>
                </View>
              </View>
              <Text style={styles.summaryHelperText}>
                Sleep debt is the total hours missed below your {targetHours}h target over the past 7 days.
              </Text>
            </>
          )}
        </View>

        {/* Daily Routine & Energy Readiness + Add Button beside it */}
        <View style={styles.sectionHeaderRow}>
          <View style={{ flex: 1, paddingRight: 10 }}>
            <Text style={styles.sectionHeading}>Daily Routine & Energy Readiness</Text>
            <Text style={styles.sectionSubHeading}>
              Events rated by your sleep debt, stress, and time of day
            </Text>
          </View>
          <TouchableOpacity style={styles.addBtn} onPress={openAddModal} activeOpacity={0.8}>
            <Ionicons name="add" size={18} color="#fff" />
            <Text style={styles.addBtnText}>Add</Text>
          </TouchableOpacity>
        </View>

        {dayBlocks.length === 0 ? (
          <View style={styles.blockCard}>
            <Text style={{ color: '#94a3b8', fontSize: 13, textAlign: 'center', paddingVertical: 14 }}>
              No events scheduled for {formatShortDate(selectedDay)}. Tap "+ Add" to add one.
            </Text>
          </View>
        ) : (
          dayBlocks.map((block) => {
            const evalResult = evaluateBlock(block);
            return (
              <View key={block.id} style={styles.blockCard}>
                <View style={styles.blockTopRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.blockTitle}>{block.title}</Text>
                    <Text style={styles.blockTime}>
                      {block.startTimeStr} – {block.endTimeStr} • {block.type} • {block.intensity}
                    </Text>
                    {!!block.location && (
                      <Text style={styles.blockMeta}>📍 {block.location}</Text>
                    )}
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                    <TouchableOpacity
                      onPress={() => openEditModal(block)}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Ionicons name="pencil-outline" size={18} color="#94a3b8" />
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => handleDeleteBlock(block.id)}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Ionicons name="trash-outline" size={18} color="#64748b" />
                    </TouchableOpacity>
                  </View>
                </View>

                <View style={styles.blockBadgeRow}>
                  <View style={[styles.capBadge, { backgroundColor: evalResult.bg }]}>
                    <Text style={[styles.capBadgeText, { color: evalResult.color }]}>
                      {evalResult.status} ({evalResult.score}%)
                    </Text>
                  </View>
                </View>

                <Text style={styles.blockAdvice}>{evalResult.advice}</Text>
                {!!block.notes && <Text style={styles.blockNotes}>Note: {block.notes}</Text>}
              </View>
            );
          })
        )}
      </ScrollView>

      {/* Add to schedule Full-Screen Modal (Image 2) */}
      <Modal
        visible={isAddModalOpen}
        animationType="slide"
        onRequestClose={() => setIsAddModalOpen(false)}
      >
        <LinearGradient colors={['#121223', '#1a1a33']} style={{ flex: 1 }}>
          <ScrollView
            contentContainerStyle={{ padding: 20, paddingTop: 48, paddingBottom: 40 }}
            showsVerticalScrollIndicator={false}
          >
            {/* Header */}
            <TouchableOpacity
              style={styles.modalBackRow}
              onPress={() => setIsAddModalOpen(false)}
              activeOpacity={0.7}
            >
              <Ionicons name="chevron-back" size={22} color="#fff" />
              <Text style={styles.modalHeaderTitle}>
                {editingBlockId ? 'Edit schedule' : 'Add to schedule'}
              </Text>
            </TouchableOpacity>
            <Text style={styles.modalSubtitle}>
              Tell SOMNiA what is on your day so it can estimate how ready you will be for each
              event.
            </Text>

            {/* Form Card */}
            <View style={styles.formCard}>
              <Text style={styles.inputLabel}>What is it?</Text>
              <TextInput
                style={styles.input}
                placeholder="Project meeting"
                placeholderTextColor="#64748b"
                value={newTitle}
                onChangeText={setNewTitle}
              />

              <Text style={styles.inputLabel}>Type</Text>
              <View style={styles.typeWrap}>
                {TASK_TYPES.map((t) => {
                  const active = newType === t;
                  return (
                    <TouchableOpacity
                      key={t}
                      style={[styles.typePill, active && styles.typePillActive]}
                      onPress={() => setNewType(t)}
                    >
                      <Text style={[styles.typeText, active && styles.typeTextActive]}>{t}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={styles.inputLabel}>Date</Text>
              <TouchableOpacity
                style={styles.pickerField}
                onPress={() => setPickerMode('date')}
                activeOpacity={0.75}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Ionicons name="calendar-outline" size={18} color="#94a3b8" />
                  <Text style={styles.pickerText}>{formatShortDate(newDate)}</Text>
                </View>
                <Ionicons name="chevron-down" size={18} color="#94a3b8" />
              </TouchableOpacity>

              <View style={{ flexDirection: 'row', gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>Starts</Text>
                  <TouchableOpacity
                    style={styles.pickerField}
                    onPress={() => setPickerMode('start')}
                    activeOpacity={0.75}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <Ionicons name="time-outline" size={18} color="#94a3b8" />
                      <Text style={styles.pickerText}>{formatTime12h(newStartTime)}</Text>
                    </View>
                    <Ionicons name="chevron-down" size={16} color="#94a3b8" />
                  </TouchableOpacity>
                </View>

                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>Ends</Text>
                  <TouchableOpacity
                    style={styles.pickerField}
                    onPress={() => setPickerMode('end')}
                    activeOpacity={0.75}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <Ionicons name="time-outline" size={18} color="#94a3b8" />
                      <Text style={styles.pickerText}>{formatTime12h(newEndTime)}</Text>
                    </View>
                    <Ionicons name="chevron-down" size={16} color="#94a3b8" />
                  </TouchableOpacity>
                </View>
              </View>

              <Text style={styles.inputLabel}>How mentally demanding?</Text>
              <View style={styles.segmentedRow}>
                {(['Light', 'Moderate', 'Intense'] as TaskIntensity[]).map((lvl) => {
                  const active = newIntensity === lvl;
                  return (
                    <TouchableOpacity
                      key={lvl}
                      style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                      onPress={() => setNewIntensity(lvl)}
                    >
                      <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
                        {lvl}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <Text style={styles.helperText}>
                Intense means it needs your full focus, like a presentation or an important exam.
              </Text>

              <Text style={styles.inputLabel}>Repeat</Text>
              <TouchableOpacity
                style={styles.pickerField}
                onPress={() => {
                  const idx = REPEAT_OPTIONS.indexOf(newRepeat);
                  setNewRepeat(REPEAT_OPTIONS[(idx + 1) % REPEAT_OPTIONS.length]);
                }}
                activeOpacity={0.75}
              >
                <Text style={styles.pickerText}>{newRepeat}</Text>
                <Ionicons name="chevron-down" size={18} color="#94a3b8" />
              </TouchableOpacity>

              <Text style={styles.inputLabel}>
                Location <Text style={{ color: '#64748b' }}>(optional)</Text>
              </Text>
              <TextInput
                style={styles.input}
                placeholder="Add a place"
                placeholderTextColor="#64748b"
                value={newLocation}
                onChangeText={setNewLocation}
              />

              <Text style={styles.inputLabel}>
                Notes <Text style={{ color: '#64748b' }}>(optional)</Text>
              </Text>
              <TextInput
                style={[styles.input, { minHeight: 74, textAlignVertical: 'top' }]}
                multiline
                placeholder="Anything that might affect your energy..."
                placeholderTextColor="#64748b"
                value={newNotes}
                onChangeText={setNewNotes}
              />
            </View>

            <TouchableOpacity
              style={styles.saveFullBtn}
              onPress={handleSaveBlock}
              activeOpacity={0.85}
            >
              <Text style={styles.saveFullBtnText}>Save to schedule</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.cancelTextBtn}
              onPress={() => setIsAddModalOpen(false)}
              activeOpacity={0.7}
            >
              <Text style={styles.cancelLinkText}>Cancel</Text>
            </TouchableOpacity>
          </ScrollView>

          {pickerMode && (
            <DateTimePicker
              value={
                pickerMode === 'date'
                  ? newDate
                  : pickerMode === 'start'
                    ? newStartTime
                    : newEndTime
              }
              mode={pickerMode === 'date' ? 'date' : 'time'}
              display={Platform.OS === 'ios' ? 'spinner' : 'default'}
              onChange={(_, selected) => {
                const mode = pickerMode;
                setPickerMode(null);
                if (!selected) return;
                if (mode === 'date') setNewDate(selected);
                else if (mode === 'start') setNewStartTime(selected);
                else if (mode === 'end') setNewEndTime(selected);
              }}
            />
          )}
        </LinearGradient>
      </Modal>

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

              {/* Active Tab: Scheduler */}
              <TouchableOpacity
                style={[
                  homeStyles.drawerNavItem,
                  {
                    backgroundColor: 'rgba(168, 85, 247, 0.14)',
                    borderWidth: 1,
                    borderColor: 'rgba(168, 85, 247, 0.4)',
                  },
                ]}
                onPress={() => setIsMenuOpen(false)}
              >
                <Ionicons name="calendar" size={22} color="#c084fc" />
                <Text style={[homeStyles.drawerNavText, { color: '#c084fc', fontWeight: 'bold' }]}>
                  Scheduler
                </Text>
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
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  pageTitle: { color: '#fff', fontSize: 24, fontWeight: '800' },
  datePill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(139, 92, 246, 0.35)',
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  datePillText: { color: '#e2e8f0', fontSize: 12, fontWeight: '700' },
  weekStrip: { flexDirection: 'row', gap: 6, marginBottom: 18 },
  dayCard: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  dayCardSelected: {
    backgroundColor: 'rgba(139, 92, 246, 0.2)',
    borderColor: '#a855f7',
  },
  dayName: { color: '#94a3b8', fontSize: 11, fontWeight: '600' },
  dayNameSelected: { color: '#e9d5ff' },
  dayNum: { color: '#e2e8f0', fontSize: 16, fontWeight: '800', marginTop: 3 },
  dayNumSelected: { color: '#ffffff' },
  dayDot: { width: 5, height: 5, borderRadius: 2.5, marginTop: 5 },
  summaryCard: {
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(139, 92, 246, 0.25)',
    marginBottom: 20,
  },
  metricsRow: { flexDirection: 'row', alignItems: 'center' },
  metricBox: { flex: 1, alignItems: 'center' },
  metricDivider: { width: 1, height: 50, backgroundColor: 'rgba(255,255,255,0.1)' },
  metricLabel: { color: '#94a3b8', fontSize: 12, fontWeight: '600' },
  metricVal: { fontSize: 28, fontWeight: '900', marginVertical: 4 },
  metricSub: { color: '#cbd5e1', fontSize: 11, textAlign: 'center' },
  summaryHelperText: {
    color: '#94a3b8',
    fontSize: 11,
    textAlign: 'center',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.07)',
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionHeading: { color: '#e2e8f0', fontSize: 15, fontWeight: '700' },
  sectionSubHeading: { color: '#94a3b8', fontSize: 11, marginTop: 2 },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#8b5cf6',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
  },
  addBtnText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  blockCard: {
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    marginBottom: 12,
  },
  blockTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  blockTitle: { color: '#fff', fontSize: 15, fontWeight: '700' },
  blockTime: { color: '#94a3b8', fontSize: 12, marginTop: 3 },
  blockMeta: { color: '#a5b4fc', fontSize: 11, marginTop: 3 },
  blockBadgeRow: { flexDirection: 'row', marginTop: 10, marginBottom: 8 },
  capBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  capBadgeText: { fontSize: 12, fontWeight: '700' },
  blockAdvice: { color: '#cbd5e1', fontSize: 12, lineHeight: 17 },
  blockNotes: { color: '#94a3b8', fontSize: 11, marginTop: 6, fontStyle: 'italic' },
  modalBackRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  modalHeaderTitle: { color: '#fff', fontSize: 20, fontWeight: '800' },
  modalSubtitle: { color: '#94a3b8', fontSize: 13, lineHeight: 19, marginBottom: 18 },
  formCard: {
    backgroundColor: '#18182e',
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    marginBottom: 20,
  },
  inputLabel: { color: '#e2e8f0', fontSize: 13, fontWeight: '600', marginTop: 14, marginBottom: 8 },
  input: {
    backgroundColor: '#111122',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: '#fff',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  typeWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  typePill: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: '#111122',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  typePillActive: { backgroundColor: 'rgba(139, 92, 246, 0.22)', borderColor: '#8b5cf6' },
  typeText: { color: '#cbd5e1', fontSize: 12, fontWeight: '600' },
  typeTextActive: { color: '#fff', fontWeight: '700' },
  pickerField: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#111122',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  pickerText: { color: '#fff', fontSize: 13, fontWeight: '600' },
  segmentedRow: {
    flexDirection: 'row',
    backgroundColor: '#111122',
    borderRadius: 999,
    padding: 4,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  segmentBtn: { flex: 1, paddingVertical: 10, borderRadius: 999, alignItems: 'center' },
  segmentBtnActive: {
    backgroundColor: 'rgba(139, 92, 246, 0.25)',
    borderWidth: 1,
    borderColor: '#8b5cf6',
  },
  segmentText: { color: '#94a3b8', fontSize: 13, fontWeight: '600' },
  segmentTextActive: { color: '#fff', fontWeight: '700' },
  helperText: { color: '#94a3b8', fontSize: 11, marginTop: 8, lineHeight: 16 },
  saveFullBtn: {
    backgroundColor: '#8b5cf6',
    borderRadius: 999,
    paddingVertical: 15,
    alignItems: 'center',
    marginBottom: 12,
  },
  saveFullBtnText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  cancelTextBtn: { alignItems: 'center', paddingVertical: 8 },
  cancelLinkText: { color: '#cbd5e1', fontSize: 14, fontWeight: '600' },
});
