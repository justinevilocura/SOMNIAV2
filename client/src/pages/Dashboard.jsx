import React, { useState, createContext, useContext } from 'react';
import { motion } from 'framer-motion';
import Sidebar from '../components/sidebar.jsx';
import DashboardCard from '../components/DashboardCard';
import HeartRate from '../components/HeartRate.jsx';
import SleepSession from '../components/SleepSession.jsx';
import Step from '../components/Steps.jsx';
import { AppContext } from '../context/AppContext';
import axios from 'axios';
import Ai from '../components/ai.jsx';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ReferenceLine
} from 'recharts';

import {
  ArrowTrendingUpIcon,
  ArrowTrendingDownIcon,
  BeakerIcon,
  ExclamationTriangleIcon,
  ArrowPathIcon,
} from '@heroicons/react/24/outline';

// Create a context for refresh functionality
const RefreshContext = createContext();

const StatCard = ({ icon: Icon, title, value, trend, trendValue, trendLabel }) => (
  <motion.div
    initial={{ opacity: 0, y: 20 }}
    animate={{ opacity: 1, y: 0 }}
    className="bg-gray-900/95 rounded-2xl p-6 border border-gray-800/50 backdrop-blur-xl"
  >
    <div className="flex items-start justify-between">
      <div className="w-12 h-12 bg-blue-500/10 rounded-xl flex items-center justify-center">
        <Icon className="w-6 h-6 text-blue-400" />
      </div>
      {trend && (
        <div
          className={`flex items-center ${
            trend === 'up' ? 'text-green-500' : 'text-red-500'
          } bg-gray-900/50 px-3 py-1.5 rounded-full`}
        >
          {trend === 'up' ? (
            <ArrowTrendingUpIcon className="w-4 h-4 mr-1" />
          ) : (
            <ArrowTrendingDownIcon className="w-4 h-4 mr-1" />
          )}
          <span className="text-sm font-medium">{trendValue}</span>
        </div>
      )}
    </div>
    <div className="mt-4">
      <div className="text-gray-400 text-sm mb-1">{title}</div>
      <div className="text-2xl text-white font-light">{value}</div>
      {trendLabel && (
        <div className="text-sm text-gray-400 mt-1">{trendLabel}</div>
      )}
    </div>
  </motion.div>
);

const AIModelStatus = () => (
  <motion.div
    initial={{ opacity: 0, y: 20 }}
    animate={{ opacity: 1, y: 0 }}
    className="bg-gray-900/95 rounded-2xl p-8 border border-gray-800/50 backdrop-blur-xl col-span-full"
  >
    <div className="flex items-center space-x-4 text-yellow-500 mb-6">
      <BeakerIcon className="w-8 h-8" />
      <h2 className="text-xl font-light">AI Prediction Model</h2>
    </div>
    <div className="flex items-center space-x-3 bg-yellow-500/10 p-4 rounded-xl">
      <ExclamationTriangleIcon className="w-6 h-6 text-yellow-500" />
      <p className="text-yellow-400">
        The AI prediction model is currently under development. This feature will be available soon.
      </p>
    </div>
  </motion.div>
);

/* ------------------------- SLEEP HISTORY VIEW ------------------------- */

const SleepHistoryView = () => {
  const { backendUrl, userData: statsUser } = useContext(AppContext);
  const [weekFilter, setWeekFilter] = useState('thisWeek'); // 'thisWeek' | 'lastWeek'
  const [sleepHistory, setSleepHistory] = useState({
    averageSleepTime: 0,
    sleepEfficiency: 0,
    deepSleepHours: 0,
    recentSessions: [],
    weeklyPattern: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [lastUpdated, setLastUpdated] = useState(null);

  const fetchSleepHistory = async () => {
    try {
      setLoading(true);
      setError(null);

      // Try to fetch detailed sleep session data
      let response;
      try {
        response = await axios.get(`${backendUrl}/api/sleepSession/history`, {
          withCredentials: true,
          timeout: 15000,
        });
      } catch (detailedError) {
        // Fallback to basic stats if history endpoint doesn't exist
        response = await axios.get(`${backendUrl}/api/sleepSession/stats`, {
          withCredentials: true,
          timeout: 10000,
        });
      }

      if (response.data.success) {
        let calculatedHistory;

        if (response.data.data.sessions) {
          // Detailed history available
          calculatedHistory = calculateSleepHistory(response.data.data.sessions);
        } else {
          // Basic stats only
          calculatedHistory = calculateBasicHistory(response.data.data);
        }

        setSleepHistory(calculatedHistory);
        setLastUpdated(new Date());
      } else {
        setError('Unable to load sleep history');
      }
    } catch (err) {
      console.error('Error fetching sleep history:', err);
      setError('Unable to load sleep history');
    } finally {
      setLoading(false);
    }
  };

  const calculateSleepHistory = (sessions) => {
    if (!sessions || sessions.length === 0) {
      return {
        averageSleepTime: 0,
        sleepEfficiency: 0,
        deepSleepHours: 0,
        recentSessions: [],
        weeklyPattern: [],
      };
    }

    // Filter out redundant partial/duplicate sessions that are completely contained inside another session
    const uniqueSessions = sessions.filter((sessionA, idxA) => {
      const aStart = new Date(sessionA.startTime).getTime();
      const aEnd = new Date(sessionA.endTime).getTime();
      return !sessions.some((sessionB, idxB) => {
        if (idxA === idxB) return false;
        const bStart = new Date(sessionB.startTime).getTime();
        const bEnd = new Date(sessionB.endTime).getTime();
        return bStart <= aStart && bEnd >= aEnd && (bEnd - bStart) > (aEnd - aStart);
      });
    });

    // Sort sessions by date (most recent first)
    const sortedSessions = uniqueSessions.sort(
      (a, b) => new Date(b.startTime) - new Date(a.startTime)
    );

    // Get last 30 days of data for calculations
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const recentSessions = sortedSessions.filter(
      (session) => new Date(session.startTime) >= thirtyDaysAgo
    );

    // Calculate average sleep time
    let totalSleepMinutes = 0;
    let totalDeepSleepMinutes = 0;
    let totalTimeInBed = 0;

    recentSessions.forEach((session) => {
      const sessionDuration = calculateSessionDuration(session); // hours
      const sessionMinutes = sessionDuration * 60;

      totalSleepMinutes += sessionMinutes;

      // Time in bed (from start to end)
      const timeInBed =
        (new Date(session.endTime) - new Date(session.startTime)) /
        (1000 * 60);
      totalTimeInBed += timeInBed;

      // Deep sleep if stages available
      if (session.stages && session.stages.length > 0) {
        const deepSleepStages = session.stages.filter(
          (stage) => stage.stage === 5
        ); // DEEP sleep
        deepSleepStages.forEach((stage) => {
          const deepSleepDuration =
            (new Date(stage.endTime) - new Date(stage.startTime)) /
            (1000 * 60);
          totalDeepSleepMinutes += deepSleepDuration;
        });
      } else {
        // Estimate deep sleep as 20% of total sleep if no stages
        totalDeepSleepMinutes += sessionMinutes * 0.2;
      }
    });

    const nightsCount = recentSessions.length;

    // Hours slept per night (avg)
    const averageSleepTime =
      nightsCount > 0 ? totalSleepMinutes / nightsCount / 60 : 0;
    const averageDeepSleep =
      nightsCount > 0 ? totalDeepSleepMinutes / nightsCount / 60 : 0;

    // Clinical Sleep Efficiency = Net Sleep Time / Total Time in Bed (%)
    const sleepEfficiency =
      totalTimeInBed > 0
        ? Math.min(100, Math.round((totalSleepMinutes / totalTimeInBed) * 100))
        : 0;

    // Weekly pattern for last 7 calendar days
    const weeklyPattern = createWeeklyPattern(recentSessions);

    return {
      averageSleepTime,
      sleepEfficiency,
      deepSleepHours: averageDeepSleep,
      recentSessions, // All recent sessions
      weeklyPattern,
    };
  };

  const calculateBasicHistory = (basicData) => {
    const avgHoursPerSession =
      basicData.sessionCount > 0
        ? basicData.totalSleepHours / basicData.sessionCount
        : 0;

    const TARGET_HOURS = 8;
    // Assume in-bed ≈ asleep for basic summary
    const durationFactor =
      avgHoursPerSession >= TARGET_HOURS
        ? 1
        : avgHoursPerSession > 0
        ? avgHoursPerSession / TARGET_HOURS
        : 0;

    const sleepEfficiency = Math.round(durationFactor * 100);

    return {
      averageSleepTime: Math.round(avgHoursPerSession * 10) / 10,
      sleepEfficiency,
      deepSleepHours: Math.round(avgHoursPerSession * 0.22 * 10) / 10, // ~22% deep sleep
      recentSessions: [],
      weeklyPattern: [],
    };
  };

  const calculateSessionDuration = (session) => {
    if (session.durationHours !== undefined && session.durationHours !== null) {
      return session.durationHours;
    }
    if (session.durationMinutes !== undefined && session.durationMinutes !== null) {
      return session.durationMinutes / 60;
    }
    // Net sleep from stages excluding AWAKE (1) and OUT_OF_BED (3)
    if (session.stages && session.stages.length > 0) {
      let stageMs = 0;
      session.stages.forEach((stage) => {
        if (stage.startTime && stage.endTime && stage.stage !== 1 && stage.stage !== 3) {
          const s = new Date(stage.startTime).getTime();
          const e = new Date(stage.endTime).getTime();
          if (!isNaN(s) && !isNaN(e) && e > s) {
            stageMs += (e - s);
          }
        }
      });
      if (stageMs > 0) return stageMs / (1000 * 60 * 60);
    }
    const start = new Date(session.startTime).getTime();
    const end = new Date(session.endTime).getTime();
    if (!isNaN(start) && !isNaN(end) && end > start) {
      return (end - start) / (1000 * 60 * 60);
    }
    return 0;
  };

  // Weekly pattern: Rolling 7 days ('thisWeek' = 6..0 days ago, 'lastWeek' = 13..7 days ago)
  const createWeeklyPattern = (sessions, filter = 'thisWeek') => {
    const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const now = new Date();
    const pattern = [];
    const offset = filter === 'lastWeek' ? 7 : 0;

    // Loop through 7 days in the selected week window
    for (let i = 6 + offset; i >= 0 + offset; i--) {
      const date = new Date(now);
      date.setDate(now.getDate() - i);
      const dayName = dayNames[date.getDay()];

      // Sessions that belong to this day (based on wake-up / endTime)
      const sessionsForDay = sessions.filter((session) => {
        const sessionDate = new Date(session.endTime || session.startTime);
        return sessionDate.toDateString() === date.toDateString();
      });

      // Sort sessions by start time
      const sortedSessions = [...sessionsForDay].sort(
        (a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime()
      );

      // Filter out redundant sessions completely contained within another session
      const uniqueDaySessions = sortedSessions.filter((sessionA, idxA) => {
        const aStart = new Date(sessionA.startTime).getTime();
        const aEnd = new Date(sessionA.endTime).getTime();
        return !sortedSessions.some((sessionB, idxB) => {
          if (idxA === idxB) return false;
          const bStart = new Date(sessionB.startTime).getTime();
          const bEnd = new Date(sessionB.endTime).getTime();
          return bStart <= aStart && bEnd >= aEnd && (bEnd - bStart) > (aEnd - aStart);
        });
      });

      // Sum net sleep duration across all valid sessions for this day
      let dayDuration = 0;
      uniqueDaySessions.forEach((s) => {
        dayDuration += calculateSessionDuration(s);
      });

      let qualitySum = 0;
      let qualityCount = 0;

      sessionsForDay.forEach((s) => {
        const q = calculateSleepQuality(s);
        qualitySum += q;
        qualityCount += 1;
      });

      const avgQuality = qualityCount > 0 ? Math.round(qualitySum / qualityCount) : 0;

      pattern.push({
        day: dayName,
        date: date.toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
        }),
        duration: dayDuration,
        quality: avgQuality,
      });
    }

    return pattern;
  };

  const calculateSleepQuality = (session) => {
    const duration = calculateSessionDuration(session); // Net sleep hours
    if (!duration || duration <= 0) return 0;

    // 1. Duration Score (0 - 50 pts): 8.0h target, slight penalty > 10h
    let durationScore = 0;
    if (duration <= 10) {
      durationScore = Math.min(50, Math.pow(Math.min(duration, 8.5) / 8.0, 1.25) * 50);
    } else {
      durationScore = Math.max(30, 50 - (duration - 10) * 8);
    }

    // 2. Sleep Efficiency Score (0 - 25 pts): Net sleep / Time in bed
    const startMs = new Date(session.startTime).getTime();
    const endMs = new Date(session.endTime).getTime();
    const timeInBedHours =
      !isNaN(startMs) && !isNaN(endMs) && endMs > startMs
        ? (endMs - startMs) / (1000 * 60 * 60)
        : duration;
    const bedEfficiency = Math.min(1, duration / Math.max(0.1, timeInBedHours));
    const efficiencyScore = Math.max(0, Math.min(25, ((bedEfficiency - 0.5) / 0.5) * 25));

    // 3. Restorative Stages Score (0 - 25 pts): Deep (20% target) + REM (25% target)
    let stageScore = 0;
    if (session.stages && session.stages.length > 0) {
      let deepMs = 0;
      let remMs = 0;
      session.stages.forEach((stage) => {
        const s = new Date(stage.startTime).getTime();
        const e = new Date(stage.endTime).getTime();
        if (!isNaN(s) && !isNaN(e) && e > s) {
          if (stage.stage === 5) deepMs += e - s;
          else if (stage.stage === 6) remMs += e - s;
        }
      });
      const netSleepMs = duration * 3600000;
      const deepRatio = netSleepMs > 0 ? deepMs / netSleepMs : 0;
      const remRatio = netSleepMs > 0 ? remMs / netSleepMs : 0;

      const deepPts = Math.min(15, (deepRatio / 0.2) * 15);
      const remPts = Math.min(10, (remRatio / 0.25) * 10);
      stageScore = deepPts + remPts;
    } else {
      // Scale proportionally from duration + efficiency if watch didn't supply stage arrays
      stageScore = ((durationScore / 50) * 0.6 + (efficiencyScore / 25) * 0.4) * 25;
    }

    return Math.min(100, Math.max(10, Math.round(durationScore + efficiencyScore + stageScore)));
  };

  const formatSleepTime = (hours) => {
    if (!hours || hours === 0) return '0h 0m';
    const totalMinutes = Math.round(hours * 60);
    const h = Math.floor(totalMinutes / 60);
    const m = totalMinutes % 60;
    return m === 0 ? `${h}h` : `${h}h ${m}m`;
  };

  React.useEffect(() => {
    fetchSleepHistory();

    const interval = setInterval(() => {
      fetchSleepHistory();
    }, 15 * 60 * 1000); // Refresh every 15 minutes

    return () => clearInterval(interval);
  }, [backendUrl]);

  // Compute filtered Weekly Pattern, Recent Sessions, and summary metrics for the selected week
  const {
    filteredPattern,
    filteredRecentSessions,
    weekRangeLabel,
    weekAverageSleepTime,
    weekSleepEfficiency,
  } = React.useMemo(() => {
    const sessions = sleepHistory.recentSessions || [];
    const pattern = createWeeklyPattern(sessions, weekFilter);

    const now = new Date();
    const offset = weekFilter === 'lastWeek' ? 7 : 0;

    const windowStart = new Date(now);
    windowStart.setDate(now.getDate() - (6 + offset));
    windowStart.setHours(0, 0, 0, 0);

    const windowEnd = new Date(now);
    windowEnd.setDate(now.getDate() - offset);
    windowEnd.setHours(23, 59, 59, 999);

    const filteredSessions = sessions.filter((session) => {
      const refDate = new Date(session.endTime || session.startTime);
      return refDate >= windowStart && refDate <= windowEnd;
    });

    let weekAvgSleep = 0;
    let weekEff = 0;

    if (filteredSessions.length > 0) {
      let totalSleepMin = 0;
      let totalBedMin = 0;
      filteredSessions.forEach((session) => {
        const durHrs = calculateSessionDuration(session);
        totalSleepMin += durHrs * 60;
        const bedMs = new Date(session.endTime) - new Date(session.startTime);
        if (!isNaN(bedMs) && bedMs > 0) {
          totalBedMin += bedMs / (1000 * 60);
        }
      });
      weekAvgSleep = totalSleepMin / filteredSessions.length / 60;
      weekEff =
        totalBedMin > 0
          ? Math.min(100, Math.round((totalSleepMin / totalBedMin) * 100))
          : 0;
    } else if (sessions.length === 0) {
      weekAvgSleep = sleepHistory.averageSleepTime;
      weekEff = sleepHistory.sleepEfficiency;
    }

    const fmt = (d) =>
      d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

    return {
      filteredPattern: pattern,
      filteredRecentSessions: filteredSessions,
      weekRangeLabel: `${fmt(windowStart)} – ${fmt(windowEnd)}`,
      weekAverageSleepTime: weekAvgSleep,
      weekSleepEfficiency: weekEff,
    };
  }, [sleepHistory.recentSessions, sleepHistory.averageSleepTime, sleepHistory.sleepEfficiency, weekFilter]);

  if (loading) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-gray-900/95 rounded-2xl p-8 border border-gray-800/50 backdrop-blur-xl animate-pulse"
      >
        <div className="w-48 h-6 bg-gray-700/50 rounded mb-6"></div>
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {[1, 2].map((i) => (
              <div key={i} className="bg-gray-800/50 p-4 rounded-xl">
                <div className="w-24 h-4 bg-gray-700/50 rounded mb-2"></div>
                <div className="w-16 h-6 bg-gray-700/50 rounded"></div>
              </div>
            ))}
          </div>
          <div className="h-[300px] bg-gray-800/50 rounded-xl"></div>
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-6"
    >
      <GlobalRefreshButton />

      <div className="space-y-6">
        {/* Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="bg-gray-800/50 p-4 rounded-xl">
            <div className="text-sm text-gray-400">Average Sleep Time</div>
            <div className="text-xl text-white mt-1">
              {(() => {
                const validDays = (filteredPattern || []).filter((d) => d.duration > 0);
                const avgHrs =
                  validDays.length > 0
                    ? validDays.reduce((acc, d) => acc + d.duration, 0) / validDays.length
                    : weekAverageSleepTime;
                return formatSleepTime(avgHrs);
              })()}
            </div>
            <div className="text-xs text-gray-500 mt-1">
              {weekFilter === 'thisWeek' ? 'This Week' : 'Last Week'} ({weekRangeLabel})
            </div>
          </div>
          <div className="bg-gray-800/50 p-4 rounded-xl">
            <div className="text-sm text-gray-400">Sleep Efficiency</div>
            <div className="text-xl text-white mt-1">
              {weekSleepEfficiency}%
            </div>
            <div className="text-xs text-gray-500 mt-1">
              {weekSleepEfficiency === 0
                ? 'No sessions recorded'
                : weekSleepEfficiency >= 90
                ? 'Excellent'
                : weekSleepEfficiency >= 85
                ? 'Good'
                : weekSleepEfficiency >= 75
                ? 'Fair'
                : 'Needs improvement'}
            </div>
          </div>
        </div>

        {/* Weekly Pattern Visualization (Sun–Sat bars) */}
        {(() => {
          const getAgeBaseline = (age, birthdate) => {
            let ageMonths = 25 * 12;
            let ageYears = 25;
            if (typeof age === 'number' && age > 0) {
              ageYears = age;
              ageMonths = age * 12;
            } else if (birthdate) {
              const birth = new Date(birthdate);
              if (!isNaN(birth.getTime())) {
                const now = new Date();
                ageMonths = (now.getFullYear() - birth.getFullYear()) * 12 + (now.getMonth() - birth.getMonth());
                ageYears = ageMonths / 12;
              }
            }
            if (ageMonths <= 3) return { target: 15.5, range: '14–17 hrs' };
            if (ageMonths <= 12) return { target: 14, range: '12–16 hrs' };
            if (ageYears <= 2) return { target: 12.5, range: '11–14 hrs' };
            if (ageYears <= 5) return { target: 11.5, range: '10–13 hrs' };
            if (ageYears <= 12) return { target: 10.5, range: '9–12 hrs' };
            if (ageYears <= 17) return { target: 9, range: '8–10 hrs' };
            if (ageYears <= 64) return { target: 8, range: '7–9 hrs' };
            return { target: 7.5, range: '7–8 hrs' };
          };

          const { userData: ctxUser } = useContext(AppContext) || {};
          const baseline = getAgeBaseline(ctxUser?.age, ctxUser?.birthdate);
          const targetSleepHours = baseline.target;
          const recommendedRange = baseline.range;
          const tHrs = Math.floor(targetSleepHours);
          const tMins = Math.round((targetSleepHours - tHrs) * 60);
          const targetLabel = tMins > 0 ? `${tHrs}.${tMins.toString().padStart(2, '0')}h` : `${tHrs}h`;

          const barValues = (filteredPattern || []).map((d) => (d.duration ? Math.round(d.duration * 10) / 10 : 0));
          const rawMax = Math.max(...barValues, targetSleepHours, 8);
          const yMax = Math.ceil(rawMax / 2) * 2;
          const step = yMax >= 12 ? 4 : 2;
          const yTicks = [];
          for (let t = 0; t <= yMax; t += step) yTicks.push(t);
          if (yTicks[yTicks.length - 1] !== yMax) yTicks.push(yMax);

          return (
        <div className="bg-gray-800/50 border border-gray-700/60 rounded-2xl p-5 sm:p-6 shadow-lg">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
            <div>
              <h3 className="text-lg text-white font-medium">7-Day Sleep Summary</h3>
              <p className="text-xs text-gray-400 mt-0.5">
                Hours slept per night (Recommended: {recommendedRange}) • {weekRangeLabel}
              </p>
            </div>
            <div className="flex flex-col items-start sm:items-end gap-2 text-xs">
              <div className="inline-flex bg-gray-900/80 border border-gray-700/60 rounded-lg p-1">
                <button
                  type="button"
                  onClick={() => setWeekFilter('thisWeek')}
                  className={`px-3 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                    weekFilter === 'thisWeek'
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-gray-400 hover:text-white'
                  }`}
                >
                  Last 7 days
                </button>
                <button
                  type="button"
                  onClick={() => setWeekFilter('lastWeek')}
                  className={`px-3 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                    weekFilter === 'lastWeek'
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-gray-400 hover:text-white'
                  }`}
                >
                  Previous 7 days
                </button>
              </div>
              <div className="flex items-center gap-4">
                <span className="flex items-center gap-1.5 text-gray-300">
                  <span className="w-3 h-3 rounded-sm bg-blue-500 inline-block" />
                  Sleep Duration (hrs)
                </span>
                <span className="flex items-center gap-1.5 text-emerald-400">
                  <span className="w-4 border-t-2 border-dashed border-emerald-400 inline-block" />
                  {targetLabel} Target Goal
                </span>
              </div>
            </div>
          </div>

          {filteredPattern && filteredPattern.length > 0 ? (
            <div className="w-full h-64 sm:h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={filteredPattern.map((d) => ({
                    day: d.day,
                    date: d.date,
                    hours: d.duration ? Math.round(d.duration * 10) / 10 : 0,
                    durationText: formatSleepTime(d.duration),
                    quality: d.quality || 0,
                  }))}
                  margin={{ top: 15, right: 10, left: -15, bottom: 5 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#374151" vertical={false} />
                  <XAxis
                    dataKey="day"
                    stroke="#9CA3AF"
                    fontSize={12}
                    tickLine={false}
                    axisLine={{ stroke: '#4B5563' }}
                  />
                  <YAxis
                    stroke="#9CA3AF"
                    fontSize={12}
                    tickLine={false}
                    axisLine={{ stroke: '#4B5563' }}
                    domain={[0, yMax]}
                    ticks={yTicks}
                    unit="h"
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(59, 130, 246, 0.08)' }}
                    content={({ active, payload }) => {
                      if (active && payload && payload.length) {
                        const data = payload[0].payload;
                        return (
                          <div className="bg-gray-900 border border-gray-700 p-3 rounded-lg shadow-xl text-xs space-y-1">
                            <p className="font-semibold text-white">{data.day}{data.date ? ` (${data.date})` : ''}</p>
                            <p className="text-blue-400 font-medium">Duration: {data.durationText}</p>
                            {data.quality > 0 && (
                              <p className="text-emerald-400">Sleep Quality: {data.quality}%</p>
                            )}
                          </div>
                        );
                      }
                      return null;
                    }}
                  />
                  {/* Age-Based Recommended Reference Line */}
                  <ReferenceLine
                    y={targetSleepHours}
                    stroke="#10B981"
                    strokeDasharray="4 4"
                    strokeWidth={1.5}
                    label={{
                      value: `${targetLabel} Target`,
                      position: 'insideTopRight',
                      fill: '#10B981',
                      fontSize: 11,
                    }}
                  />
                  <Bar
                    dataKey="hours"
                    fill="#3B82F6"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={44}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="flex items-center justify-center h-44 text-sm text-gray-400">
              No sleep pattern data available yet.
            </div>
          )}
        </div>
          );
        })()}

        {/* Recent Sessions */}
        {sleepHistory.recentSessions.length > 0 && (
          <div className="bg-gray-800/50 rounded-xl p-6">
            <div className="mb-4">
              <h3 className="text-lg text-white font-light">
                Recent Sleep Sessions
              </h3>
              <p className="text-xs text-gray-400 mt-0.5">
                {weekFilter === 'thisWeek' ? 'This Week' : 'Last Week'} ({weekRangeLabel}) • {filteredRecentSessions.length} session{filteredRecentSessions.length !== 1 ? 's' : ''}
              </p>
            </div>
            {filteredRecentSessions.length > 0 ? (
              <div className="space-y-3 max-h-[500px] overflow-y-auto pr-2">
                {filteredRecentSessions.map((session, index) => (
                  <div
                    key={session.id || index}
                    className="flex justify-between items-center py-2 border-b border-gray-700/30 last:border-b-0"
                  >
                    <div>
                      <div className="text-sm text-white">
                        {new Date(session.endTime || session.startTime).toLocaleDateString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          weekday: 'short',
                        })}
                      </div>
                      <div className="text-xs text-gray-400">
                        {new Date(session.startTime).toLocaleTimeString(
                          'en-US',
                          {
                            hour: '2-digit',
                            minute: '2-digit',
                          }
                        )}{' '}
                        -{' '}
                        {new Date(session.endTime).toLocaleTimeString('en-US', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-sm text-white">
                        {formatSleepTime(calculateSessionDuration(session))}
                      </div>
                      <div className="text-xs text-gray-400">
                        Quality: {calculateSleepQuality(session)}%
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-8 text-center text-sm text-gray-400">
                No sleep sessions recorded for {weekRangeLabel}.
              </div>
            )}
          </div>
        )}
      </div>

      {error && (
        <div className="mt-4 bg-red-900/20 border border-red-800/50 rounded-xl p-4">
          <p className="text-red-400 text-sm">{error}</p>
        </div>
      )}
    </motion.div>
  );
};

/* ------------------------- STATISTICS VIEW ------------------------- */

const StatisticsView = () => {
  const { backendUrl, userData: statsUser } = useContext(AppContext);
  const [statistics, setStatistics] = useState({
    weekly: {
      averageSleepScore: 0,
      sleepConsistency: 0,
      sleepDebt: 0,
      averageDuration: 0,
    },
    monthly: {
      qualityTrend: 0,
      deepSleepRatio: 0,
      averageLatency: 0,
      totalSessions: 0,
    },
    yearly: {
      bestMonth: 'N/A',
      worstMonth: 'N/A',
      yearProgress: 0,
      totalHours: 0,
    },
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [lastUpdated, setLastUpdated] = useState(null);

  const fetchSleepStatistics = async () => {
    try {
      setLoading(true);
      setError(null);

      // First try to get detailed stats, fallback to basic stats
      let response;
      try {
        response = await axios.get(
          `${backendUrl}/api/sleepSession/detailed-stats`,
          {
            withCredentials: true,
            timeout: 10000,
          }
        );
      } catch (detailedError) {
        response = await axios.get(`${backendUrl}/api/sleepSession/stats`, {
          withCredentials: true,
          timeout: 10000,
        });
      }

      if (response.data.success) {
        let calculatedStats;

        if (response.data.data.sessions) {
          // Detailed stats available
          calculatedStats = calculateStatistics(response.data.data.sessions);
        } else {
          // Basic stats only
          calculatedStats = calculateBasicStatistics(response.data.data);
        }

        setStatistics(calculatedStats);
        setLastUpdated(new Date());
      } else {
        setError('Unable to load sleep statistics');
      }
    } catch (err) {
      console.error('Error fetching sleep statistics:', err);
      setError('Unable to load sleep statistics');
    } finally {
      setLoading(false);
    }
  };

  const calculateStatistics = (sessions) => {
    if (!sessions || sessions.length === 0) {
      return {
        weekly: {
          averageSleepScore: 0,
          sleepConsistency: 0,
          sleepDebt: 0,
          averageDuration: 0,
        },
        monthly: {
          qualityTrend: 0,
          deepSleepRatio: 0,
          averageLatency: 0,
          totalSessions: 0,
        },
        yearly: {
          bestMonth: 'N/A',
          worstMonth: 'N/A',
          yearProgress: 0,
          totalHours: 0,
        },
      };
    }

    const now = new Date();
    const sundayStart = new Date(now);
    sundayStart.setDate(now.getDate() - now.getDay());
    sundayStart.setHours(0, 0, 0, 0);
    const saturdayEnd = new Date(sundayStart);
    saturdayEnd.setDate(sundayStart.getDate() + 6);
    saturdayEnd.setHours(23, 59, 59, 999);

    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
    const yearStart = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0);
    const yearEnd = new Date(now.getFullYear(), 11, 31, 23, 59, 59, 999);

    const weeklySessions = sessions.filter((s) => {
      const d = new Date(s.endTime || s.startTime);
      return d >= sundayStart && d <= saturdayEnd;
    });
    const monthlySessions = sessions.filter((s) => {
      const d = new Date(s.endTime || s.startTime);
      return d >= monthStart && d <= monthEnd;
    });
    const yearlySessions = sessions.filter((s) => {
      const d = new Date(s.endTime || s.startTime);
      return d >= yearStart && d <= yearEnd;
    });

    return {
      weekly: calculateWeeklyStats(weeklySessions),
      monthly: calculateMonthlyStats(monthlySessions),
      yearly: calculateYearlyStats(yearlySessions),
    };
  };

  const calculateBasicStatistics = (basicData) => {
    const avgHoursPerSession =
      basicData.sessionCount > 0
        ? basicData.totalSleepHours / basicData.sessionCount
        : 0;

    return {
      weekly: {
        averageSleepScore: Math.min(
          100,
          Math.max(0, Math.round(avgHoursPerSession * 12.5))
        ),
        sleepConsistency:
          basicData.sessionCount >= 7
            ? 85
            : Math.round(basicData.sessionCount * 12),
        sleepDebt: Math.round((8 - avgHoursPerSession) * 10) / 10,
        averageDuration: Math.round(avgHoursPerSession * 10) / 10,
      },
      monthly: {
        qualityTrend:
          avgHoursPerSession > 7 ? 5 : avgHoursPerSession > 6 ? 0 : -3,
        deepSleepRatio: Math.round(avgHoursPerSession * 3),
        averageLatency: Math.max(
          5,
          Math.round(20 - avgHoursPerSession * 2)
        ),
        totalSessions: basicData.sessionCount,
      },
      yearly: {
        bestMonth: basicData.sessionCount > 0 ? 'Current' : 'N/A',
        worstMonth: 'N/A',
        yearProgress: basicData.totalSleepHours > 0 ? 15 : 0,
        totalHours: Math.round(basicData.totalSleepHours),
      },
    };
  };

  const calculateSessionDuration = (session) => {
    if (session.durationHours !== undefined && session.durationHours !== null) {
      return session.durationHours;
    }
    if (session.durationMinutes !== undefined && session.durationMinutes !== null) {
      return session.durationMinutes / 60;
    }
    if (session.stages && session.stages.length > 0) {
      let stageMs = 0;
      session.stages.forEach((stage) => {
        if (stage.startTime && stage.endTime && stage.stage !== 1 && stage.stage !== 3) {
          const s = new Date(stage.startTime).getTime();
          const e = new Date(stage.endTime).getTime();
          if (!isNaN(s) && !isNaN(e) && e > s) {
            stageMs += (e - s);
          }
        }
      });
      if (stageMs > 0) return stageMs / (1000 * 60 * 60);
    }
    const start = new Date(session.startTime).getTime();
    const end = new Date(session.endTime).getTime();
    if (!isNaN(start) && !isNaN(end) && end > start) {
      return (end - start) / (1000 * 60 * 60);
    }
    return 0;
  };

  const calculateWeeklyStats = (sessions) => {
    if (sessions.length === 0) {
      return {
        averageSleepScore: 0,
        sleepConsistency: 0,
        sleepDebt: 0,
        averageDuration: 0,
      };
    }

    let totalDuration = 0;
    let totalQualityScore = 0;
    const sleepStartMinutes = [];
    const sleepDurations = [];

    sessions.forEach((session) => {
      const duration = calculateSessionDuration(session);
      totalDuration += duration;
      sleepDurations.push(duration);

      // Compute multi-factor session quality score (duration 50% + efficiency 25% + Deep/REM 25%)
      const durScore =
        duration <= 10
          ? Math.min(50, Math.pow(Math.min(duration, 8.5) / 8.0, 1.25) * 50)
          : Math.max(30, 50 - (duration - 10) * 8);
      const startMs = new Date(session.startTime).getTime();
      const endMs = new Date(session.endTime).getTime();
      const bedHrs =
        !isNaN(startMs) && !isNaN(endMs) && endMs > startMs
          ? (endMs - startMs) / 3600000
          : duration;
      const bedEff = bedHrs > 0 ? Math.min(1, duration / bedHrs) : 1;
      const effScore = Math.max(0, Math.min(25, ((bedEff - 0.5) / 0.5) * 25));

      let stageScore = 0;
      if (session.stages && session.stages.length > 0) {
        let deepMs = 0;
        let remMs = 0;
        session.stages.forEach((st) => {
          const sT = new Date(st.startTime).getTime();
          const eT = new Date(st.endTime).getTime();
          if (!isNaN(sT) && !isNaN(eT) && eT > sT) {
            if (st.stage === 5) deepMs += eT - sT;
            else if (st.stage === 6) remMs += eT - sT;
          }
        });
        const netMs = duration * 3600000;
        const deepRatio = netMs > 0 ? deepMs / netMs : 0;
        const remRatio = netMs > 0 ? remMs / netMs : 0;
        stageScore =
          Math.min(15, (deepRatio / 0.2) * 15) +
          Math.min(10, (remRatio / 0.25) * 10);
      } else {
        stageScore = ((durScore / 50) * 0.6 + (effScore / 25) * 0.4) * 25;
      }
      totalQualityScore += Math.min(
        100,
        Math.max(10, Math.round(durScore + effScore + stageScore))
      );

      // Wraparound-safe bedtime in minutes relative to 6:00 PM (1080)
      const startD = new Date(session.startTime);
      let mins = startD.getHours() * 60 + startD.getMinutes();
      if (mins < 12 * 60) mins += 24 * 60; // Post-midnight (e.g. 2:30 AM -> 1590 mins)
      sleepStartMinutes.push(mins);
    });

    // Group durations by calendar day so multiple sessions on the same day match Mobile's daily Avg Duration
    const dayTotalsMap = {};
    sessions.forEach((s, idx) => {
      const dKey = new Date(s.endTime || s.startTime).toDateString();
      dayTotalsMap[dKey] = (dayTotalsMap[dKey] || 0) + (sleepDurations[idx] || 0);
    });
    const dailyDurations = Object.values(dayTotalsMap).filter((h) => h > 0);
    const avgDuration =
      dailyDurations.length > 0
        ? dailyDurations.reduce((a, b) => a + b, 0) / dailyDurations.length
        : totalDuration / sessions.length;
    const sleepScore = Math.round(totalQualityScore / sessions.length);
    const consistency = (() => {
      if (dailyDurations.length <= 1) return dailyDurations.length === 1 ? 100 : 0;
      const meanDur = dailyDurations.reduce((a, b) => a + b, 0) / dailyDurations.length;
      const avgDev =
        dailyDurations.reduce((acc, d) => acc + Math.abs(d - meanDur), 0) / dailyDurations.length;
      return Math.max(30, Math.min(100, Math.round(100 - avgDev * 15)));
    })();
    const getTargetByAge = (age, birthdate) => {
      let ageMonths = 25 * 12;
      let ageYears = 25;
      if (typeof age === 'number' && age > 0) {
        ageYears = age;
        ageMonths = age * 12;
      } else if (birthdate) {
        const birth = new Date(birthdate);
        if (!isNaN(birth.getTime())) {
          const now = new Date();
          ageMonths = (now.getFullYear() - birth.getFullYear()) * 12 + (now.getMonth() - birth.getMonth());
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
    const userTarget = getTargetByAge(statsUser?.age, statsUser?.birthdate);
    const sleepDebt =
      dailyDurations.length > 0
        ? Math.round(dailyDurations.reduce((acc, h) => acc + Math.max(0, userTarget - h), 0) * 10) / 10
        : 0;

    return {
      averageSleepScore: sleepScore,
      sleepConsistency: consistency,
      sleepDebt: sleepDebt,
      averageDuration: avgDuration,
    };
  };

  const calculateMonthlyStats = (sessions) => {
    if (sessions.length === 0) {
      return {
        qualityTrend: 0,
        deepSleepRatio: 0,
        averageLatency: 0,
        totalSessions: 0,
      };
    }

    // Sort newest first so secondHalf = recent half, firstHalf = older half
    const sorted = [...sessions].sort(
      (a, b) => new Date(b.endTime || b.startTime) - new Date(a.endTime || a.startTime)
    );
    const mid = Math.floor(sorted.length / 2);
    const recentHalf = sorted.slice(0, mid || sorted.length);
    const olderHalf = sorted.slice(mid);

    const olderAvg =
      olderHalf.reduce((sum, s) => sum + calculateSessionDuration(s), 0) /
      olderHalf.length;
    const recentAvg =
      recentHalf.reduce((sum, s) => sum + calculateSessionDuration(s), 0) /
      recentHalf.length;

    const qualityTrend =
      olderAvg > 0 ? Math.round(((recentAvg - olderAvg) / olderAvg) * 100) : 0;

    let totalDeepSleep = 0;
    let totalSleep = 0;
    let latencySum = 0;
    let latencyCount = 0;

    sessions.forEach((session) => {
      const duration = calculateSessionDuration(session);
      totalSleep += duration;

      if (session.stages && session.stages.length > 0) {
        const orderedStages = [...session.stages].sort(
          (a, b) => new Date(a.startTime) - new Date(b.startTime)
        );
        const deepSleep = orderedStages
          .filter((stage) => stage.stage === 5)
          .reduce((sum, stage) => {
            const stageDuration =
              (new Date(stage.endTime) - new Date(stage.startTime)) /
              (1000 * 60 * 60);
            return sum + stageDuration;
          }, 0);
        totalDeepSleep += deepSleep;

        // Compute true Sleep Onset Latency from leading AWAKE / OUT_OF_BED stages
        let leadingAwakeMins = 0;
        for (const st of orderedStages) {
          if (st.stage === 1 || st.stage === 3) {
            leadingAwakeMins +=
              (new Date(st.endTime) - new Date(st.startTime)) / 60000;
          } else {
            break;
          }
        }
        if (leadingAwakeMins > 0) {
          latencySum += leadingAwakeMins;
          latencyCount++;
        } else {
          // Normal settling time (~8-12m) when watch begins directly in Light sleep
          const bedHrs =
            (new Date(session.endTime) - new Date(session.startTime)) / 3600000;
          const eff = bedHrs > 0 ? duration / bedHrs : 0.95;
          latencySum += Math.max(6, Math.min(18, Math.round((1 - eff) * 120 + 7)));
          latencyCount++;
        }
      }
    });

    const deepSleepRatio =
      totalSleep > 0 ? Math.round((totalDeepSleep / totalSleep) * 100) : 0;
    const averageLatency =
      latencyCount > 0 ? Math.round(latencySum / latencyCount) : 0;

    return {
      qualityTrend,
      deepSleepRatio,
      averageLatency,
      totalSessions: sessions.length,
    };
  };

  const calculateYearlyStats = (sessions) => {
    if (sessions.length === 0) {
      return {
        bestMonth: 'N/A',
        worstMonth: 'N/A',
        yearProgress: 0,
        totalHours: 0,
      };
    }

    const monthlyData = {};
    let totalHours = 0;

    const sortedChron = [...sessions].sort(
      (a, b) => new Date(a.endTime || a.startTime) - new Date(b.endTime || b.startTime)
    );

    sortedChron.forEach((session) => {
      const refDate = new Date(session.endTime || session.startTime);
      const month = refDate.toLocaleString('default', {
        month: 'long',
      });
      const duration = calculateSessionDuration(session);

      if (!monthlyData[month]) {
        monthlyData[month] = { total: 0, count: 0, firstTime: refDate.getTime() };
      }

      monthlyData[month].total += duration;
      monthlyData[month].count += 1;
      totalHours += duration;
    });

    const monthAverages = Object.entries(monthlyData).map(
      ([month, data]) => ({
        month,
        average: data.total / data.count,
        firstTime: data.firstTime,
      })
    );

    const byBest = [...monthAverages].sort((a, b) => b.average - a.average);
    const bestMonth = byBest.length > 0 ? byBest[0].month : 'N/A';
    const worstMonth =
      byBest.length > 0 ? byBest[byBest.length - 1].month : 'N/A';

    // Deterministic progress: latest half/month vs earlier half/month
    let yearProgress = 0;
    if (monthAverages.length >= 2) {
      const byTime = [...monthAverages].sort((a, b) => a.firstTime - b.firstTime);
      const earliestAvg = byTime[0].average;
      const latestAvg = byTime[byTime.length - 1].average;
      yearProgress =
        earliestAvg > 0
          ? Math.round(((latestAvg - earliestAvg) / earliestAvg) * 100)
          : 0;
    } else if (sortedChron.length >= 2) {
      const mid = Math.floor(sortedChron.length / 2);
      const olderAvg =
        sortedChron.slice(0, mid).reduce((s, x) => s + calculateSessionDuration(x), 0) / mid;
      const newerAvg =
        sortedChron.slice(mid).reduce((s, x) => s + calculateSessionDuration(x), 0) /
        (sortedChron.length - mid);
      yearProgress =
        olderAvg > 0 ? Math.round(((newerAvg - olderAvg) / olderAvg) * 100) : 0;
    }

    return {
      bestMonth,
      worstMonth,
      yearProgress,
      totalHours: Math.round(totalHours),
    };
  };

  const calculateConsistency = (sleepStartMinutes, sleepDurations = []) => {
    if (sleepStartMinutes.length < 2) return 50;

    const avgTime =
      sleepStartMinutes.reduce((sum, time) => sum + time, 0) / sleepStartMinutes.length;
    const variance =
      sleepStartMinutes.reduce(
        (sum, time) => sum + Math.pow(time - avgTime, 2),
        0
      ) / sleepStartMinutes.length;
    const bedtimeStdMins = Math.sqrt(variance);

    // Also factor in duration variance & circadian alignment (optimal bedtime window ~9 PM - 12:30 AM)
    let durStdHrs = 0;
    if (sleepDurations.length >= 2) {
      const avgDur =
        sleepDurations.reduce((s, d) => s + d, 0) / sleepDurations.length;
      const durVar =
        sleepDurations.reduce((s, d) => s + Math.pow(d - avgDur, 2), 0) /
        sleepDurations.length;
      durStdHrs = Math.sqrt(durVar);
    }

    // Penalize severe delayed circadian anchor (after 1:00 AM = 1500 mins)
    const lateBedPenalty = avgTime > 1500 ? Math.min(20, ((avgTime - 1500) / 120) * 15) : 0;

    const score = 100 - (bedtimeStdMins / 60) * 18 - durStdHrs * 12 - lateBedPenalty;
    return Math.max(0, Math.min(100, Math.round(score)));
  };

  const formatValue = (value, type) => {
    switch (type) {
      case 'score':
        return `${value}/100`;
      case 'percentage':
        return `${value}%`;
      case 'hours':
        return `${value}h`;
      case 'trend':
        return value > 0
          ? `↑ ${value}%`
          : value < 0
          ? `↓ ${Math.abs(value)}%`
          : '→ 0%';
      case 'minutes':
        return `${value}min`;
      default:
        return value;
    }
  };

  const getTrendColor = (value) => {
    if (value > 0) return 'text-green-500';
    if (value < 0) return 'text-red-500';
    return 'text-gray-400';
  };

  React.useEffect(() => {
    fetchSleepStatistics();

    const interval = setInterval(() => {
      fetchSleepStatistics();
    }, 10 * 60 * 1000);

    return () => clearInterval(interval);
  }, [backendUrl]);

  if (loading) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="space-y-6"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="bg-gray-900/95 rounded-2xl p-6 border border-gray-800/50 backdrop-blur-xl animate-pulse"
            >
              <div className="w-32 h-6 bg-gray-700/50 rounded mb-4"></div>
              <div className="space-y-4">
                {[1, 2, 3].map((j) => (
                  <div
                    key={j}
                    className="flex justify-between items-center"
                  >
                    <div className="w-24 h-4 bg-gray-700/50 rounded"></div>
                    <div className="w-16 h-4 bg-gray-700/50 rounded"></div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-6"
    >
      <GlobalRefreshButton />

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {/* Weekly Overview */}
        <div className="bg-gray-900/95 rounded-2xl p-6 border border-gray-800/50 backdrop-blur-xl">
          <h3 className="text-lg text-white font-light mb-4">
            Weekly Overview
          </h3>
          <div className="space-y-4">
            <div className="flex justify-between items-center">
              <span className="text-gray-400">Average Sleep Score</span>
              <span className="text-white">
                {formatValue(
                  statistics.weekly.averageSleepScore,
                  'score'
                )}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-gray-400">Sleep Consistency</span>
              <span className="text-white">
                {formatValue(
                  statistics.weekly.sleepConsistency,
                  'percentage'
                )}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-gray-400">Sleep Debt</span>
              <span
                className={
                  statistics.weekly.sleepDebt > 0
                    ? 'text-red-400'
                    : 'text-green-400'
                }
              >
                {statistics.weekly.sleepDebt > 0 ? '+' : ''}
                {formatValue(
                  statistics.weekly.sleepDebt,
                  'hours'
                )}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-gray-400">Avg Duration</span>
              <span className="text-white">
                {(() => {
                  const val = statistics.weekly.averageDuration || 0;
                  const h = Math.floor(val);
                  const m = Math.round((val - h) * 60);
                  return `${h}h ${m}m`;
                })()}
              </span>
            </div>
          </div>
        </div>

        {/* Monthly Trends */}
        <div className="bg-gray-900/95 rounded-2xl p-6 border border-gray-800/50 backdrop-blur-xl">
          <h3 className="text-lg text-white font-light mb-4">
            Monthly Trends
          </h3>
          <div className="space-y-4">
            <div className="flex justify-between items-center">
              <span className="text-gray-400">Sleep Quality Trend</span>
              <span
                className={getTrendColor(
                  statistics.monthly.qualityTrend
                )}
              >
                {formatValue(
                  statistics.monthly.qualityTrend,
                  'trend'
                )}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-gray-400">Deep Sleep Ratio</span>
              <span className="text-white">
                {formatValue(
                  statistics.monthly.deepSleepRatio,
                  'percentage'
                )}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-gray-400">Avg Sleep Latency</span>
              <span className="text-white">
                {formatValue(
                  statistics.monthly.averageLatency,
                  'minutes'
                )}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-gray-400">Total Sessions</span>
              <span className="text-white">
                {statistics.monthly.totalSessions}
              </span>
            </div>
          </div>
        </div>

        {/* Yearly Analysis */}
        <div className="bg-gray-900/95 rounded-2xl p-6 border border-gray-800/50 backdrop-blur-xl">
          <h3 className="text-lg text-white font-light mb-4">
            Yearly Analysis
          </h3>
          <div className="space-y-4">
            <div className="flex justify-between items-center">
              <span className="text-gray-400">Best Sleep Month</span>
              <span className="text-white">
                {statistics.yearly.bestMonth}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-gray-400">Worst Sleep Month</span>
              <span className="text-white">
                {statistics.yearly.worstMonth}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-gray-400">Year Progress</span>
              <span
                className={getTrendColor(
                  statistics.yearly.yearProgress
                )}
              >
                {statistics.yearly.yearProgress > 0 ? '+' : ''}
                {statistics.yearly.yearProgress}%
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-gray-400">Total Hours</span>
              <span className="text-white">
                {formatValue(
                  statistics.yearly.totalHours,
                  'hours'
                )}
              </span>
            </div>
          </div>
        </div>
      </div>

      {error && (
        <div className="bg-red-900/20 border border-red-800/50 rounded-2xl p-4">
          <p className="text-red-400 text-sm">{error}</p>
        </div>
      )}
    </motion.div>
  );
};

/* ------------------------- INSOMNIA RISK HISTORY ------------------------- */

const InsomniaRiskHistory = ({ refreshKey = 0 }) => {
  const { backendUrl, userData: statsUser } = useContext(AppContext);
  const [history, setHistory] = useState([]);
  const [weekFilter, setWeekFilter] = useState('thisWeek'); // 'thisWeek' | 'lastWeek'
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const toLocalDateKey = (date) => {
    const d = new Date(date);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  const fetchRiskHistory = async () => {
    try {
      setLoading(true);
      setError(null);

      const url = `${backendUrl}/api/ai/insomnia-risk/history`;
      const res = await axios.get(url, {
        withCredentials: true,
        timeout: 15000,
      });

      const payload = res.data;
      let items = [];

      if (Array.isArray(payload.data)) {
        items = payload.data;
      } else if (Array.isArray(payload.data?.history)) {
        items = payload.data.history;
      }

      // Sort chronologically (oldest → newest) so last element of each day is truly the latest
      const sortedItems = [...items].sort(
        (a, b) =>
          new Date(a.createdAt || a.calculatedAt || 0).getTime() -
          new Date(b.createdAt || b.calculatedAt || 0).getTime()
      );

      // Group by local day key
      const grouped = {};
      sortedItems.forEach((item) => {
        const createdAt = item.createdAt || item.calculatedAt || item.timestamp || item.time;
        const risk = item.risk;

        if (createdAt && typeof risk === 'number') {
          const d = new Date(createdAt);
          const key = toLocalDateKey(d);

          if (!grouped[key]) {
            grouped[key] = {
              date: d,
              risks: [],
              lastDays: item.windowDays || 14,
            };
          }
          grouped[key].risks.push(risk);
          if (item.windowDays) {
            grouped[key].lastDays = item.windowDays;
          }
        }
      });

      const perDay = Object.keys(grouped)
        .sort()
        .map((key) => {
          const entry = grouped[key];
          const risks = entry.risks;
          const avgRisk =
            risks.reduce((sum, r) => sum + r, 0) / risks.length;
          const lastRisk = risks[risks.length - 1];

          const avgPercent = Math.round(avgRisk * 100);
          const lastPercent = Math.round(lastRisk * 100);

          return {
            key,
            dateObj: entry.date,
            dateLabel: entry.date.toLocaleDateString('en-US', {
              month: 'short',
              day: 'numeric',
            }),
            avgRisk,
            lastRisk,
            avgPercent,
            lastPercent,
            days: entry.lastDays || 14,
          };
        });

      setHistory(perDay);
    } catch (err) {
      console.error('[InsomniaRiskHistory] Error:', err);
      setError('Unable to load insomnia risk history.');
    } finally {
      setLoading(false);
    }
  };

  React.useEffect(() => {
    fetchRiskHistory();
  }, [backendUrl, refreshKey]);

  const { filteredHistory, weekRangeLabel } = React.useMemo(() => {
    const now = new Date();
    const offset = weekFilter === 'lastWeek' ? 7 : 0;

    const windowStart = new Date(now);
    windowStart.setDate(now.getDate() - (6 + offset));
    windowStart.setHours(0, 0, 0, 0);

    const windowEnd = new Date(now);
    windowEnd.setDate(now.getDate() - offset);
    windowEnd.setHours(23, 59, 59, 999);

    const byKey = new Map(history.map((d) => [d.key, d]));
    const full7Days = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(windowStart);
      d.setDate(windowStart.getDate() + i);
      const key = toLocalDateKey(d);
      const existing = byKey.get(key);
      full7Days.push(
        existing || {
          key,
          dateLabel: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
          avgRisk: null,
          lastRisk: null,
          lastPercent: 0,
          hasPrediction: false,
        }
      );
    }

    const fmt = (d) =>
      d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

    return {
      filteredHistory: full7Days,
      weekRangeLabel: `${fmt(windowStart)} – ${fmt(windowEnd)}`,
    };
  }, [history, weekFilter]);

  if (loading) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-gray-900/95 rounded-2xl p-6 border border-gray-800/50 backdrop-blur-xl"
      >
        <div className="w-48 h-5 bg-gray-700/50 rounded mb-4"></div>
        <div className="h-24 bg-gray-800/50 rounded mb-3 animate-pulse" />
        <div className="h-6 w-40 bg-gray-800/50 rounded animate-pulse" />
      </motion.div>
    );
  }

  if (error) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-gray-900/95 rounded-2xl p-6 border border-red-800/40 backdrop-blur-xl"
      >
        <div className="flex items-center gap-2 text-red-400 mb-2">
          <ExclamationTriangleIcon className="w-5 h-5" />
          <h3 className="text-sm font-medium">Insomnia Risk History</h3>
        </div>
        <p className="text-xs text-red-300">{error}</p>
      </motion.div>
    );
  }

  if (history.length === 0) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-gray-900/95 rounded-2xl p-6 border border-gray-800/50 backdrop-blur-xl"
      >
        <h3 className="text-sm sm:text-base text-white font-medium mb-2">
          Insomnia Risk History
        </h3>
        <p className="text-xs sm:text-sm text-gray-400">
          No saved insomnia risk scores yet. Run the AI prediction to start
          building your history.
        </p>
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="bg-gray-900/95 rounded-2xl p-6 border border-gray-800/50 backdrop-blur-xl space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h3 className="text-sm sm:text-base text-white font-medium">
            {weekFilter === 'thisWeek' ? 'Your risk this week' : 'Your risk last week'}
          </h3>
          <p className="text-[11px] sm:text-xs text-gray-500 mt-0.5">
            {weekRangeLabel} · Showing {filteredHistory.length} days ·{' '}
            {filteredHistory.filter((d) => d.lastRisk !== null).length} with predictions · Bar uses the latest risk per day
          </p>
        </div>
        <div className="inline-flex bg-gray-800/80 border border-gray-700/60 rounded-lg p-1 text-xs self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setWeekFilter('thisWeek')}
            className={`px-3 py-1 rounded-md font-medium transition-colors cursor-pointer ${
              weekFilter === 'thisWeek'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-gray-400 hover:text-white'
            }`}
          >
            This Week
          </button>
          <button
            type="button"
            onClick={() => setWeekFilter('lastWeek')}
            className={`px-3 py-1 rounded-md font-medium transition-colors cursor-pointer ${
              weekFilter === 'lastWeek'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-gray-400 hover:text-white'
            }`}
          >
            Last Week
          </button>
        </div>
      </div>

      {filteredHistory.length > 0 ? (
        <>
          {/* Bar chart */}
          <div className="overflow-x-auto">
            <div className="min-w-full sm:min-w-[520px]">
              <div className="flex justify-end mb-2">
                <span className="text-[11px] text-amber-400 font-medium">
                  Moderate starts at 33%
                </span>
              </div>
              <div className="flex items-end gap-3 h-32">
                {filteredHistory.map((day) => {
                  const barBg =
                    day.lastPercent >= 66
                      ? 'bg-rose-400'
                      : day.lastPercent >= 33
                      ? 'bg-amber-400'
                      : 'bg-teal-400';
                  return (
                    <div
                      key={day.key}
                      className="flex-1 flex flex-col items-center"
                    >
                      <div className="relative w-6 sm:w-8 h-24 flex items-end justify-center">
                        {day.lastPercent > 0 && (
                          <div
                            className={`w-full rounded-t-md ${barBg} transition-all duration-300`}
                            style={{
                              height: `${Math.max(8, day.lastPercent)}%`,
                            }}
                          />
                        )}
                      </div>
                    <div className="mt-2 text-[10px] sm:text-xs text-gray-300">
                      {day.dateLabel}
                    </div>
                    <div className="text-[10px] text-gray-400">
                      {day.lastRisk !== null ? `${day.lastPercent}%` : '–'}
                    </div>
                  </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Details table */}
          <div className="border-t border-gray-800/60 pt-3">
            <table className="w-full table-fixed text-[11px] sm:text-xs text-gray-300">
              <thead>
                <tr className="text-left text-gray-500">
                  <th className="py-1 w-1/5">Date</th>
                  <th className="py-1 w-1/5">Days</th>
                  <th className="py-1 w-1/5">Analysis Period</th>
                  <th className="py-1 w-1/5">Level</th>
                  <th className="py-1 w-1/5 text-right">% (latest)</th>
                </tr>
              </thead>
              <tbody>
                {filteredHistory
                  .slice()
                  .reverse()
                  .map((day) => (
                    <tr key={day.key} className="border-t border-gray-800/40">
                      <td className="py-1.5">{day.dateLabel}</td>
                      <td className="py-1.5 text-gray-300">
                        {day.lastRisk !== null ? `${day.days || 14} Days` : '–'}
                      </td>
                      <td className="py-1.5 text-gray-300">
                        {day.lastRisk !== null ? (() => {
                          const endD = new Date(`${day.key}T00:00:00`);
                          const startD = new Date(endD);
                          startD.setDate(endD.getDate() - ((day.days || 14) - 1));
                          const fmt = (dt) =>
                            dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
                          return `${fmt(startD)} – ${fmt(endD)}`;
                        })() : '–'}
                      </td>
                      <td className="py-1.5">
                        {day.lastRisk !== null ? (() => {
                          const cat = day.lastPercent < 33 ? 'Low' : day.lastPercent < 66 ? 'Moderate' : 'High';
                          const cls =
                            cat === 'Low'
                              ? 'bg-emerald-500/20 text-emerald-400'
                              : cat === 'Moderate'
                              ? 'bg-amber-500/20 text-amber-400'
                              : 'bg-rose-500/20 text-rose-400';
                          return (
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${cls}`}>
                              {cat}
                            </span>
                          );
                        })() : '–'}
                      </td>
                      <td className="py-1.5 text-right">
                        {day.lastRisk !== null ? `${day.lastPercent}%` : '–'}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <div className="py-8 text-center text-sm text-gray-400">
          No insomnia risk history recorded for {weekRangeLabel}.
        </div>
      )}
    </motion.div>
  );
};

/* ------------------------- RISK LEVEL INDICATOR ------------------------- */

const RiskLevelIndicator = ({ percentage }) => {
  const getColor = (value) => {
    if (value <= 30) return 'text-green-500';
    if (value <= 60) return 'text-yellow-500';
    return 'text-red-500';
  };

  const getLabel = (value) => {
    if (value <= 30) return 'Low Risk';
    if (value <= 60) return 'Moderate Risk';
    return 'High Risk';
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="bg-gray-900/95 rounded-2xl p-8 border border-gray-800/50 backdrop-blur-xl col-span-2"
    >
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-xl text-white font-light">
          AI Sleep Risk Analysis
        </h2>
        <div
          className={`px-4 py-1.5 rounded-full ${
            percentage <= 30
              ? 'bg-green-500/10'
              : percentage <= 60
              ? 'bg-yellow-500/10'
              : 'bg-red-500/10'
          }`}
        >
          <span className={`text-sm font-medium ${getColor(percentage)}`}>
            {getLabel(percentage)}
          </span>
        </div>
      </div>
      <div className="flex items-end space-x-4 mb-6">
        <div className="text-5xl font-light text-white">{percentage}%</div>
        <div className={`text-lg ${getColor(percentage)} mb-1`}>
          Predicted Risk Level
        </div>
      </div>
      <div className="space-y-4">
        <div className="h-2 bg-gray-800 rounded-full overflow-hidden">
          <div
            className={`h-full ${
              percentage <= 30
                ? 'bg-green-500'
                : percentage <= 60
                ? 'bg-yellow-500'
                : 'bg-red-500'
            } transition-all duration-500`}
            style={{ width: `${percentage}%` }}
          />
        </div>
        <p className="text-gray-400 text-sm">
          Based on recent sleep patterns, heart rate variability, and activity
          levels
        </p>
      </div>
    </motion.div>
  );
};

/* ------------------------- GLOBAL REFRESH BUTTON ------------------------- */

const GlobalRefreshButton = () => {
  const { refreshAll, isRefreshing, lastRefreshTime } =
    useContext(RefreshContext);

  return (
    <motion.div
      initial={{ opacity: 0, y: -20 }}
      animate={{ opacity: 1, y: 0 }}
      className="bg-gray-900/95 rounded-xl p-4 border border-gray-800/50 backdrop-blur-xl mb-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center space-x-3">
          {lastRefreshTime && (
            <div className="text-xs text-gray-400">
              Last updated: {lastRefreshTime.toLocaleString()}
            </div>
          )}
        </div>
        <button
          onClick={refreshAll}
          disabled={isRefreshing}
          className={`flex items-center justify-center space-x-2 px-4 py-2 rounded-lg transition-all duration-200 w-full sm:w-auto ${
            isRefreshing
              ? 'bg-gray-700/50 text-gray-400 cursor-not-allowed'
              : 'bg-blue-500/10 text-blue-400 hover:bg-blue-500/20 hover:text-blue-300'
          }`}
        >
          <ArrowPathIcon
            className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`}
          />
          <span className="text-sm font-medium">
            {isRefreshing ? 'Refreshing...' : 'Refresh All Data'}
          </span>
        </button>
      </div>
    </motion.div>
  );
};

/* ------------------------- HEALTH COMPONENTS WRAPPER ------------------------- */

const HealthComponentsWrapper = () => {
  const { refreshTrigger } = useContext(RefreshContext);

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-6">
      <HeartRate key={`heart-${refreshTrigger}`} />
      <SleepSession key={`sleep-${refreshTrigger}`} />
      <Step key={`steps-${refreshTrigger}`} />
    </div>
  );
};

/* ------------------------- PREDICTION VIEW (AI + HISTORY) ------------------------- */

const PredictionView = () => {
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);

  return (
    <div className="space-y-6">
      {/* Existing AI component that shows current risk with decimals + % */}
      <Ai onPredictionSuccess={() => setHistoryRefreshKey((k) => k + 1)} />
      {/* New per-day insomnia risk history (bars + table) */}
      <InsomniaRiskHistory refreshKey={historyRefreshKey} />
    </div>
  );
};

/* ------------------------- MAIN DASHBOARD ------------------------- */

const Dashboard = () => {
  const [activeView, setActiveView] = useState('health');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastRefreshTime, setLastRefreshTime] = useState(null);
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  const handleQuickAction = (action) => {
    setActiveView(action);
  };

  const refreshAll = async () => {
    if (isRefreshing) return;

    setIsRefreshing(true);

    try {
      // Trigger re-render of all health components by updating the key
      setRefreshTrigger((prev) => prev + 1);
      setLastRefreshTime(new Date());

      // Small delay for visual feedback
      await new Promise((resolve) => setTimeout(resolve, 1000));
    } catch (error) {
      console.error('Error during refresh:', error);
    } finally {
      setIsRefreshing(false);
    }
  };

  const refreshContextValue = {
    refreshAll,
    isRefreshing,
    lastRefreshTime,
    refreshTrigger,
  };

  const renderActiveView = () => {
    switch (activeView) {
      case 'health':
        return <HealthComponentsWrapper />;
      case 'sleep':
        return <SleepHistoryView />;
      case 'statistics':
        return <StatisticsView />;
      case 'prediction':
        return <PredictionView />;
      default:
        return <HealthComponentsWrapper />;
    }
  };

  return (
    <RefreshContext.Provider value={refreshContextValue}>
      <div className="min-h-screen bg-[#0A1628] font-['Inter'] relative overflow-x-hidden">
        {/* Background gradients */}
        <div className="fixed inset-0 bg-gradient-to-br from-blue-900/20 via-transparent to-purple-900/20 pointer-events-none" />
        <div className="fixed inset-0 bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-blue-800/10 via-transparent to-transparent pointer-events-none" />

        {/* Sidebar */}
        <Sidebar />

        {/* Main Content */}
        <main
          className="min-h-screen transition-all duration-300
                     ml-16 sm:ml-20 md:ml-52 lg:ml-64
                     relative z-10"
        >
          <div className="px-4 py-6 sm:px-6 lg:px-8">
            {/* Dashboard Card */}
            <div className="mb-8">
              <DashboardCard
                onActionClick={handleQuickAction}
                activeView={activeView}
              />
            </div>

            {/* Global Refresh Button - only on health view */}
            {activeView === 'health' && <GlobalRefreshButton />}

            {/* Dynamic Content */}
            <div className="mb-8">{renderActiveView()}</div>
          </div>
        </main>
      </div>
    </RefreshContext.Provider>
  );
};

export default Dashboard;
