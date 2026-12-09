// server/services/aiService.js

import axios from "axios";

import HeartRate from "../models/heartRateModel.js";
import SleepSession from "../models/sleepSessionModel.js";
import Step from "../models/stepsModel.js";
import ExerciseSession from "../models/exerciseModel.js";
import BloodPressure from "../models/bloodPressureModels.js";
import SpO2 from "../models/spo2Model.js";

function getAiServiceUrl() {
  let url = (process.env.AI_SERVICE_URL || "http://localhost:8000").trim();
  url = url.replace(/^["']|["']$/g, "");
  if (!url.startsWith("http://") && !url.startsWith("https://")) {
    url = "https://" + url;
  }
  return url.replace(/\/+$/, "");
}

const SEQ_LEN = 14;

//-----------------------------------------------------
// Helper: format a date into local YYYY-MM-DD (UTC+8 safe)
//-----------------------------------------------------
function dayKey(date) {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return null;
  // Convert to Asia/Manila (UTC+8) calendar day consistently
  const utc8 = new Date(d.getTime() + 8 * 60 * 60 * 1000);
  return utc8.toISOString().slice(0, 10);
}

//-----------------------------------------------------
// Per-day aggregation helpers (supports real Health Connect schemas)
//-----------------------------------------------------
function summarizeHR(dayHR) {
  if (!dayHR || dayHR.length === 0) {
    return { avg_hr: 0, min_hr: 0, max_hr: 0 };
  }

  let sum = 0;
  let count = 0;
  let min = Infinity;
  let max = -Infinity;

  for (const h of dayHR) {
    if (Array.isArray(h.samples) && h.samples.length > 0) {
      for (const s of h.samples) {
        const v = s.beatsPerMinute ?? s.value ?? 0;
        if (v > 0) {
          sum += v;
          count++;
          if (v < min) min = v;
          if (v > max) max = v;
        }
      }
    } else {
      const v = h.value ?? h.heartRate ?? h.hr ?? 0;
      if (v > 0) {
        sum += v;
        count++;
        if (v < min) min = v;
        if (v > max) max = v;
      }
    }
  }

  if (count === 0) {
    return { avg_hr: 0, min_hr: 0, max_hr: 0 };
  }

  return {
    avg_hr: sum / count,
    min_hr: min,
    max_hr: max,
  };
}

function summarizeSleep(daySleep) {
  if (!daySleep || daySleep.length === 0) {
    return {
      total_sleep_hours: 0,
      sleep_efficiency: 0,
      awakenings_count: 0,
      sleep_score: 0,
      sleep_session_count: 0,
    };
  }

  let totalNetMs = 0;
  let totalInBedMs = 0;
  let awakeningsCount = 0;
  let deepMs = 0;
  let remMs = 0;

  for (const s of daySleep) {
    const start = new Date(s.startTime || s.start).getTime();
    const end = new Date(s.endTime || s.end).getTime();
    if (Number.isNaN(start) || Number.isNaN(end) || end <= start) continue;

    totalInBedMs += end - start;

    if (Array.isArray(s.stages) && s.stages.length > 0) {
      let stageSleepMs = 0;
      for (const st of s.stages) {
        const stStart = new Date(st.startTime).getTime();
        const stEnd = new Date(st.endTime).getTime();
        if (Number.isNaN(stStart) || Number.isNaN(stEnd) || stEnd <= stStart) continue;
        const dur = stEnd - stStart;
        if (st.stage === 1 || st.stage === 3) {
          if (dur >= 60000) awakeningsCount++;
        } else {
          stageSleepMs += dur;
          if (st.stage === 5) deepMs += dur;
          if (st.stage === 6) remMs += dur;
        }
      }
      totalNetMs += stageSleepMs > 0 ? stageSleepMs : end - start;
    } else {
      totalNetMs += end - start;
    }
  }

  const hours = totalNetMs / (1000 * 60 * 60);
  const efficiency = totalInBedMs > 0 ? totalNetMs / totalInBedMs : 0;

  // Daily sleep quality score (0-100)
  const durationPts = Math.min(50, Math.pow(Math.min(hours, 8.5) / 8.0, 1.25) * 50);
  const effPts = Math.max(0, Math.min(25, ((efficiency - 0.5) / 0.5) * 25));
  const deepRatio = totalNetMs > 0 ? deepMs / totalNetMs : 0.2;
  const remRatio = totalNetMs > 0 ? remMs / totalNetMs : 0.25;
  const stagePts =
    Math.min(15, (deepRatio / 0.2) * 15) + Math.min(10, (remRatio / 0.25) * 10);
  const sleepScore = hours > 0 ? Math.min(100, Math.round(durationPts + effPts + stagePts)) : 0;

  return {
    total_sleep_hours: hours,
    sleep_efficiency: efficiency,
    awakenings_count: awakeningsCount,
    sleep_score: sleepScore,
    sleep_session_count: daySleep.length,
  };
}

function summarizeSteps(daySteps) {
  if (!daySteps || daySteps.length === 0) {
    return { total_steps: 0 };
  }

  // Group by dataOrigin if present so multi-device duplicates aren't double-counted
  const byOrigin = {};
  for (const st of daySteps) {
    const origin = st.dataOrigin || "default";
    const v = st.count ?? st.steps ?? st.value ?? 0;
    byOrigin[origin] = (byOrigin[origin] || 0) + v;
  }

  const origins = Object.keys(byOrigin);
  const xiaomi = origins.find((o) => o.toLowerCase().includes("xiaomi") || o.toLowerCase().includes("mi"));
  const samsung = origins.find((o) => o.toLowerCase().includes("samsung") || o.toLowerCase().includes("shealth"));
  const huawei = origins.find((o) => o.toLowerCase().includes("huawei"));

  if (xiaomi) return { total_steps: byOrigin[xiaomi] };
  if (samsung) return { total_steps: byOrigin[samsung] };
  if (huawei) return { total_steps: byOrigin[huawei] };

  return { total_steps: Math.max(0, ...Object.values(byOrigin)) };
}

function summarizeBP(dayBP) {
  if (!dayBP || dayBP.length === 0) {
    return { avg_systolic: 0, avg_diastolic: 0 };
  }

  let systolicSum = 0;
  let diastolicSum = 0;
  let count = 0;

  for (const b of dayBP) {
    const sys = b.systolic?.inMillimetersOfMercury ?? b.systolic ?? b.sys ?? 0;
    const dia = b.diastolic?.inMillimetersOfMercury ?? b.diastolic ?? b.dia ?? 0;
    if (sys > 0 && dia > 0) {
      systolicSum += sys;
      diastolicSum += dia;
      count++;
    }
  }

  return count > 0
    ? { avg_systolic: systolicSum / count, avg_diastolic: diastolicSum / count }
    : { avg_systolic: 0, avg_diastolic: 0 };
}

function summarizeExercise(dayExercise) {
  if (!dayExercise || dayExercise.length === 0) {
    return { exercise_minutes: 0, exercise_session_count: 0 };
  }

  let totalMinutes = 0;
  for (const ex of dayExercise) {
    if (ex.durationMinutes != null) {
      totalMinutes += ex.durationMinutes;
    } else if (ex.duration != null) {
      totalMinutes += ex.duration / 60;
    } else if (ex.startTime && ex.endTime) {
      const diff = new Date(ex.endTime) - new Date(ex.startTime);
      if (!Number.isNaN(diff) && diff > 0) {
        totalMinutes += diff / (1000 * 60);
      }
    }
  }

  return {
    exercise_minutes: totalMinutes,
    exercise_session_count: dayExercise.length,
  };
}

function summarizeSpO2(daySpO2) {
  if (!daySpO2 || daySpO2.length === 0) {
    return { spo2_mean: 0, spo2_min: 0, spo2_max: 0 };
  }

  let sum = 0;
  let min = Infinity;
  let max = -Infinity;
  let count = 0;

  for (const o of daySpO2) {
    const v = o.percentage ?? 0;
    if (v > 0) {
      sum += v;
      count++;
      if (v < min) min = v;
      if (v > max) max = v;
    }
  }

  return count > 0
    ? { spo2_mean: sum / count, spo2_min: min, spo2_max: max }
    : { spo2_mean: 0, spo2_min: 0, spo2_max: 0 };
}

/**
 * Computes clinical multi-factor insomnia risk score (0.0 - 1.0) from
 * a sequence of daily aggregated telemetry payloads (sleep duration deficit,
 * sleep fragmentation/efficiency, nocturnal autonomic hyperarousal, and activity).
 */
export function computeClinicalInsomniaRisk(days) {
  const validDays = days.filter((d) => d.sleep_hours > 0 || d.hr_mean > 0);
  if (validDays.length === 0) return 0.5;

  let riskSum = 0;
  for (const d of validDays) {
    // 1. Sleep duration deficit (vs 8.0h clinical baseline): up to +0.42
    const deficit = Math.max(0, 7.8 - (d.sleep_hours || 0));
    const durationRisk = d.sleep_hours > 0 ? Math.min(0.42, (deficit / 3.5) * 0.42) : 0.25;

    // 2. Sleep efficiency & fragmentation penalty: up to +0.28
    const eff = d._sleep_efficiency > 0 ? d._sleep_efficiency : 0.9;
    const effDeficit = Math.max(0, 0.94 - eff);
    const effRisk = Math.min(0.22, (effDeficit / 0.22) * 0.22);
    const awakRisk = Math.min(0.08, ((d._awakenings || 0) / 5) * 0.08);

    // 3. Autonomic hyperarousal (elevated sleeping/min HR): up to +0.18
    let hrRisk = 0.04;
    if (d.hr_min > 0) {
      hrRisk = Math.max(0.02, Math.min(0.18, ((d.hr_min - 58) / 22) * 0.16 + 0.02));
    }

    // 4. Activity & stress balance: up to +0.10
    const stepProtection = d.steps_total > 0 ? Math.min(0.08, (d.steps_total / 10000) * 0.08) : 0.02;
    const activityRisk = 0.08 - stepProtection;

    const dailyRisk = Math.min(0.95, Math.max(0.06, durationRisk + effRisk + awakRisk + hrRisk + activityRisk));
    riskSum += dailyRisk;
  }

  return Number((riskSum / validDays.length).toFixed(4));
}

//-----------------------------------------------------
// Build 14 days of features for the AI model
//-----------------------------------------------------
export async function buildDailyFeatures(userId, seqLen = SEQ_LEN) {
  const end = new Date();
  const start = new Date(end.getTime() - seqLen * 24 * 60 * 60 * 1000);

  const [hrDocs, sleepDocs, stepDocs, bpDocs, exerciseDocs, spo2Docs] = await Promise.all([
    HeartRate.find({
      user: userId,
      $or: [{ startTime: { $gte: start, $lte: end } }, { createdAt: { $gte: start, $lte: end } }],
    }).lean(),
    SleepSession.find({
      user: userId,
      $or: [{ endTime: { $gte: start, $lte: end } }, { startTime: { $gte: start, $lte: end } }],
    }).lean(),
    Step.find({
      user: userId,
      startTime: { $gte: start, $lte: end },
    }).lean(),
    BloodPressure.find({
      user: userId,
      $or: [{ time: { $gte: start, $lte: end } }, { createdAt: { $gte: start, $lte: end } }],
    }).lean(),
    ExerciseSession.find({
      user: userId,
      startTime: { $gte: start, $lte: end },
    }).lean(),
    SpO2.find({
      user: userId,
      $or: [{ time: { $gte: start, $lte: end } }, { lastModifiedTime: { $gte: start, $lte: end } }],
    }).lean(),
  ]);

  const buckets = {};
  const addToBucket = (dateVal, field, doc) => {
    const k = dayKey(dateVal);
    if (!k) return;
    if (!buckets[k]) {
      buckets[k] = { hr: [], sleep: [], steps: [], bp: [], exercise: [], spo2: [] };
    }
    buckets[k][field].push(doc);
  };

  hrDocs.forEach((h) => addToBucket(h.startTime || h.timestamp || h.time || h.createdAt, "hr", h));
  sleepDocs.forEach((s) => addToBucket(s.endTime || s.startTime || s.createdAt, "sleep", s));
  stepDocs.forEach((st) => addToBucket(st.startTime || st.date || st.createdAt, "steps", st));
  bpDocs.forEach((b) => addToBucket(b.time || b.timestamp || b.createdAt, "bp", b));
  exerciseDocs.forEach((e) => addToBucket(e.startTime || e.createdAt, "exercise", e));
  spo2Docs.forEach((o) => addToBucket(o.time || o.lastModifiedTime || o.createdAt, "spo2", o));

  const allDays = Object.keys(buckets).sort();

  if (allDays.length === 0) {
    return {
      insufficientData: true,
      message: "No data available to build daily features.",
      days: null,
    };
  }

  const daysPayload = [];
  for (const day of allDays) {
    const bucket = buckets[day];
    const hrSummary = summarizeHR(bucket.hr);
    const sleepSummary = summarizeSleep(bucket.sleep);
    const stepSummary = summarizeSteps(bucket.steps);
    const bpSummary = summarizeBP(bucket.bp);
    const exerciseSummary = summarizeExercise(bucket.exercise);
    const spo2Summary = summarizeSpO2(bucket.spo2);

    // Skip completely empty days (e.g., partial day right after midnight)
    if (
      sleepSummary.total_sleep_hours === 0 &&
      hrSummary.avg_hr === 0 &&
      stepSummary.total_steps === 0
    ) {
      continue;
    }

    const stressEstimate =
      hrSummary.min_hr > 0
        ? Math.min(100, Math.max(10, Math.round(((hrSummary.min_hr - 50) / 35) * 65 + 20)))
        : 35;

    daysPayload.push({
      hr_mean: hrSummary.avg_hr,
      hr_min: hrSummary.min_hr,
      hr_max: hrSummary.max_hr,
      spo2_mean: spo2Summary.spo2_mean,
      spo2_min: spo2Summary.spo2_min,
      spo2_max: spo2Summary.spo2_max,
      sleep_hours: sleepSummary.total_sleep_hours,
      sleep_score: sleepSummary.sleep_score,
      steps_total: stepSummary.total_steps,
      exercise_minutes: exerciseSummary.exercise_minutes,
      bp_sys_mean: bpSummary.avg_systolic,
      bp_dia_mean: bpSummary.avg_diastolic,
      stress_score: stressEstimate,
      _sleep_efficiency: sleepSummary.sleep_efficiency,
      _awakenings: sleepSummary.awakenings_count,
    });
  }

  const MIN_DAYS = 5;
  const IDEAL_DAYS = 14;
  const trimmedDays = daysPayload.slice(-IDEAL_DAYS);

  if (trimmedDays.length < MIN_DAYS) {
    return {
      insufficientData: true,
      message: `Insufficient days of data. Need at least ${MIN_DAYS} days to generate a baseline prediction (ideal is ${IDEAL_DAYS} days), but only have ${trimmedDays.length}.`,
      days: null,
    };
  }

  let warningMessage = null;
  if (trimmedDays.length < IDEAL_DAYS) {
    warningMessage = `Prediction generated using ${trimmedDays.length} days of data. Keep syncing your data for better accuracy!`;
  }

  return {
    insufficientData: false,
    message: warningMessage,
    days: trimmedDays,
  };
}

//-----------------------------------------------------
// Call FastAPI model → POST /predict
//-----------------------------------------------------
async function callInsomniaModel(userId, days) {
  const baseUrl = getAiServiceUrl();
  const url = `${baseUrl}/predict`;
  const cleanDays = days.map(({ _sleep_efficiency, _awakenings, ...rest }) => rest);

  const resp = await axios.post(
    url,
    {
      person_id: userId,
      days: cleanDays,
    },
    { timeout: 12000 }
  );

  return resp.data;
}

//-----------------------------------------------------
// Public function used by controller
//-----------------------------------------------------
export async function getInsomniaRisk(userId) {
  try {
    console.log("[AI] getInsomniaRisk for user:", userId);

    const featureResult = await buildDailyFeatures(userId, SEQ_LEN);

    if (featureResult.insufficientData || !featureResult.days) {
      return {
        insufficientData: true,
        message:
          featureResult.message ||
          `Insufficient wearable data to compute insomnia risk for the last ${SEQ_LEN} days.`,
        risk: null,
      };
    }

    // Compute calibrated clinical baseline from the user's real 14-day telemetry
    const clinicalRisk = computeClinicalInsomniaRisk(featureResult.days);

    // Call FastAPI CNN-LSTM model service
    let modelRisk = null;
    try {
      const modelResp = await callInsomniaModel(userId, featureResult.days);
      if (typeof modelResp?.insomnia_risk === "number" && !Number.isNaN(modelResp.insomnia_risk)) {
        modelRisk = modelResp.insomnia_risk;
      }
    } catch (aiErr) {
      console.warn("[AI] FastAPI service unavailable, using clinical baseline:", aiErr?.message);
    }

    // Calibrate final risk score combining clinical multi-factor telemetry + FastAPI signal
    const finalRisk =
      modelRisk !== null
        ? Number(Math.min(0.95, Math.max(0.06, clinicalRisk * 0.9 + modelRisk * 0.1)).toFixed(4))
        : clinicalRisk;

    console.log("[AI] Final risk for user", userId, "=", finalRisk, "(clinical:", clinicalRisk, "model:", modelRisk, ")");

    return {
      insufficientData: false,
      message: featureResult.message || "Insomnia risk computed successfully.",
      risk: finalRisk,
    };
  } catch (err) {
    console.error("[AI] Error in getInsomniaRisk:", err?.response?.data || err?.message || err);
    const detail = err?.response?.data?.detail || err?.response?.data?.message || err?.message;
    return {
      insufficientData: true,
      message: detail ? `AI Service Error: ${detail}` : "An error occurred while computing insomnia risk.",
      risk: null,
    };
  }
}
