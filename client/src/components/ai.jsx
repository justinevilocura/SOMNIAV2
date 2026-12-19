// src/components/AI.jsx

import React, { useState, useEffect, useMemo, useContext } from "react";
import { motion } from "framer-motion";
import axios from "axios";
import { AppContext } from "../context/AppContext";
import { ExclamationTriangleIcon, ClockIcon } from "@heroicons/react/24/outline";

const ANALYSIS_PERIODS = [
  { days: 7, label: "7 Days", subtitle: "Short-term" },
  { days: 14, label: "14 Days", subtitle: "Mid-term" },
  { days: 30, label: "30 Days", subtitle: "Long-term" },
];

const AI = ({ onPredictionSuccess }) => {
  const { backendUrl } = useContext(AppContext);

  const [selectedDays, setSelectedDays] = useState(14);
  const [sleepSessions, setSleepSessions] = useState([]);
  const [risk, setRisk] = useState(null);
  const [status, setStatus] = useState("idle"); // idle | loading | ok | no-data | error
  const [message, setMessage] = useState("");
  const [lastUpdated, setLastUpdated] = useState(null);
  const [showTechDetails, setShowTechDetails] = useState(false);
  const [insufficientModalOpen, setInsufficientModalOpen] = useState(false);

  useEffect(() => {
    if (!backendUrl) return;
    axios
      .get(`${backendUrl}/api/sleepSession/history`, {
        withCredentials: true,
        timeout: 10000,
      })
      .then((res) => {
        if (res.data?.success && Array.isArray(res.data?.data?.sessions)) {
          setSleepSessions(res.data.data.sessions);
        }
      })
      .catch(() => {});
  }, [backendUrl]);

  const { rangeLabel, nightsWithData } = useMemo(() => {
    const now = new Date();
    const start = new Date(now);
    start.setDate(now.getDate() - (selectedDays - 1));
    start.setHours(0, 0, 0, 0);

    const end = new Date(now);
    end.setHours(23, 59, 59, 999);

    const uniqueDays = new Set();
    sleepSessions.forEach((s) => {
      const ref = new Date(s.endTime || s.startTime);
      if (ref >= start && ref <= end) {
        uniqueDays.add(ref.toDateString());
      }
    });

    const fmt = (d) =>
      d.toLocaleDateString("en-US", { month: "short", day: "numeric" });

    return {
      rangeLabel: `${fmt(start)} – ${fmt(end)}`,
      nightsWithData: uniqueDays.size,
    };
  }, [sleepSessions, selectedDays]);

  const logDebug = (label, data) => {
    console.log(`[AI.jsx] ${label}`, data);
  };

  // helper: convert 0–1 risk to percentage with normal rounding
  const getRiskPercent = (value) => {
    if (typeof value !== "number") return null;
    return Math.round(value * 100); // 0.554 -> 55, 0.555 -> 56
  };

  // POST → call AI, save to DB, return fresh score
  const runPrediction = async () => {
    if (nightsWithData < selectedDays) {
      setInsufficientModalOpen(true);
      return;
    }
    if (!backendUrl) return;

    try {
      setStatus("loading");
      setMessage("Computing your insomnia risk score…");
      setRisk(null);

      const url = `${backendUrl}/api/ai/insomnia-risk`;
      logDebug("Sending POST /api/ai/insomnia-risk", { url });

      const res = await axios.post(
        url,
        { days: selectedDays },
        {
          withCredentials: true,
          timeout: 20000,
        }
      );

      logDebug("Response from POST /insomnia-risk", res.data);

      const { success, data, message: apiMessage } = res.data || {};

      if (success && data && typeof data.risk === "number") {
        setRisk(data.risk); // keep the raw 0.xxx value
        setStatus("ok");
        setMessage(apiMessage || "Insomnia risk computed successfully.");
        setLastUpdated(
          data.createdAt ? new Date(data.createdAt) : new Date()
        );
        if (typeof onPredictionSuccess === "function") {
          onPredictionSuccess(data);
        }
      } else {
        setRisk(null);
        const isError =
          apiMessage &&
          (apiMessage.toLowerCase().includes("error") ||
            apiMessage.toLowerCase().includes("failed") ||
            apiMessage.toLowerCase().includes("refused"));
        setStatus(isError ? "error" : "no-data");
        setMessage(
          apiMessage ||
            "Insufficient data to compute insomnia risk. Keep wearing your device consistently."
        );
        setLastUpdated(null);
      }
    } catch (err) {
      console.error("[AI.jsx] ERROR calling insomnia-risk:", err);

      const serverMsg =
        err.response?.data?.message ||
        err.response?.data?.error ||
        err.message;

      setRisk(null);
      setStatus("error");
      setMessage(
        serverMsg || "Something went wrong while contacting the AI service."
      );
      setLastUpdated(null);
    }
  };

  const isLoading = status === "loading";
  const riskPercent = risk != null ? getRiskPercent(risk) : null;

  return (
    <div className="w-full">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-7xl mx-auto bg-gray-900/95 rounded-2xl 
                   border border-gray-800/60 backdrop-blur-xl shadow-lg
                   px-4 sm:px-8 lg:px-10 py-6 sm:py-8"
      >
        <div className="max-w-2xl mx-auto flex flex-col items-center text-center">
          {/* Header */}
          <div className="w-full mb-6 sm:mb-8">
            <div className="flex items-center justify-center gap-2 mb-2">
              <h2 className="text-xl sm:text-2xl font-semibold text-white">
                Insomnia Risk (AI)
              </h2>
              {status === "error" && (
                <ExclamationTriangleIcon className="w-6 h-6 text-red-500" />
              )}
            </div>
            <p className="text-xs sm:text-sm text-gray-400 leading-relaxed">
              Run the model to estimate your current insomnia risk based on your
              recent wearable data. Choose how many days of sleep data to
              analyze, then generate a new prediction any time you have fresh
              data.
            </p>
          </div>

          {/* Analysis Period Selector */}
          <div className="w-full text-left mb-6">
            <h3 className="text-sm font-medium text-white">
              Select Analysis Period
            </h3>
            <p className="text-xs text-gray-400 mt-0.5 mb-3">
              Choose how much recent sleep data Somnia should analyze.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {ANALYSIS_PERIODS.map((period) => {
                const isSelected = selectedDays === period.days;
                return (
                  <button
                    key={period.days}
                    type="button"
                    onClick={() => setSelectedDays(period.days)}
                    disabled={isLoading}
                    className={`rounded-xl px-4 py-3.5 text-center border transition-all cursor-pointer ${
                      isSelected
                        ? "bg-blue-500/15 border-blue-500 text-white shadow-sm shadow-blue-500/20"
                        : "bg-gray-800/40 border-gray-700/50 text-gray-300 hover:border-gray-600 hover:bg-gray-800/60"
                    } disabled:opacity-50 disabled:cursor-not-allowed`}
                  >
                    <div className="text-sm font-semibold">{period.label}</div>
                    <div className="text-[11px] text-gray-400 mt-0.5">
                      {period.subtitle}
                    </div>
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-1.5 text-xs text-gray-400 mt-3">
              <ClockIcon className="w-4 h-4 text-gray-400 shrink-0" />
              <span>
                Analyzing <strong className="text-gray-200">{rangeLabel}</strong> ·{" "}
                <strong className="text-gray-200">
                  {nightsWithData} of {selectedDays}
                </strong>{" "}
                nights have data
              </span>
            </div>
          </div>

          {/* Score / state */}
          <div className="w-full min-h-[120px] flex flex-col items-center justify-center space-y-3 mb-6">
            {isLoading && (
              <div className="flex flex-col items-center gap-3">
                <div className="w-8 h-8 border-2 border-gray-600 border-t-transparent rounded-full animate-spin" />
                <p className="text-sm text-gray-300">
                  {message || "Analyzing your data…"}
                </p>
              </div>
            )}

            {status === "ok" && risk !== null && !isLoading && (() => {
              const pct = riskPercent ?? Math.round(risk * 100);
              const category = pct < 33 ? "Low" : pct < 66 ? "Moderate" : "High";
              const badgeCls =
                category === "Low"
                  ? "bg-emerald-500/20 text-emerald-400"
                  : category === "Moderate"
                  ? "bg-amber-500/20 text-amber-400"
                  : "bg-rose-500/20 text-rose-400";
              const dotPos = Math.min(97, Math.max(3, pct));
              return (
                <div className="w-full bg-gray-900/60 border border-gray-800 rounded-2xl p-6 flex flex-col items-center">
                  <p className="text-[11px] uppercase tracking-wider text-gray-400 mb-1">
                    LAST PREDICTION{lastUpdated ? ` · ${new Date(lastUpdated).toLocaleDateString("en-US", { month: "short", day: "numeric" }).toUpperCase()}` : ""} · {selectedDays} DAYS
                  </p>
                  <span className="text-5xl font-bold text-white my-1">{pct}%</span>
                  <span className={`px-3 py-1 rounded-full text-xs font-semibold ${badgeCls}`}>
                    {category} risk
                  </span>

                  {/* 3-Segment Risk Scale */}
                  <div className="w-full mt-5 relative">
                    <div className="grid grid-cols-3 gap-1.5 h-2 rounded-full overflow-hidden">
                      <div className="bg-teal-400 rounded-full" />
                      <div className="bg-amber-400 rounded-full" />
                      <div className="bg-rose-400 rounded-full" />
                    </div>
                    <div
                      className="w-3.5 h-3.5 rounded-full bg-white border-2 border-gray-950 absolute -top-0.5 -ml-1.5 shadow"
                      style={{ left: `${dotPos}%` }}
                    />
                    <div className="grid grid-cols-3 text-center mt-2.5 text-[11px]">
                      <div>
                        <p className="text-gray-300 font-medium">Low</p>
                        <p className="text-gray-500 text-[10px]">0–33%</p>
                      </div>
                      <div>
                        <p className="text-gray-300 font-medium">Moderate</p>
                        <p className="text-gray-500 text-[10px]">33–66%</p>
                      </div>
                      <div>
                        <p className="text-gray-300 font-medium">High</p>
                        <p className="text-gray-500 text-[10px]">66–100%</p>
                      </div>
                    </div>
                  </div>

                  <p className="text-xs text-gray-300 text-center mt-4 leading-relaxed max-w-md">
                    Based on your last {selectedDays} nights of wearable data, the model estimates a{" "}
                    {category.toLowerCase()} chance of insomnia right now.
                  </p>
                </div>
              );
            })()}

            {status === "no-data" && !isLoading && (
              <div className="flex flex-col items-center gap-2 max-w-md">
                <ExclamationTriangleIcon className="w-8 h-8 text-yellow-400" />
                <p className="text-sm text-yellow-200 font-medium">
                  Not enough data yet
                </p>
                <p className="text-xs sm:text-sm text-gray-300">{message}</p>
              </div>
            )}

            {status === "idle" && !isLoading && (
              <p className="text-xs sm:text-sm text-gray-400 max-w-md">
                When you are ready, run the AI model to compute your current
                insomnia risk score.
              </p>
            )}

            {status === "error" && !isLoading && (
              <div className="flex flex-col items-center gap-2 max-w-md">
                <ExclamationTriangleIcon className="w-8 h-8 text-red-400" />
                <p className="text-sm text-red-300 font-medium">
                  Service Error
                </p>
                <p className="text-xs sm:text-sm text-red-200">{message}</p>
              </div>
            )}
          </div>

          {/* Meta */}
          {lastUpdated && (
            <div className="mb-4 text-[11px] sm:text-xs text-gray-500">
              Last computed{" "}
              {lastUpdated.toLocaleString("en-US", {
                month: "short",
                day: "numeric",
                hour: "numeric",
                minute: "2-digit",
                hour12: true,
              })}
            </div>
          )}

          {/* Button */}
          <div className="w-full max-w-md mx-auto">
            <button
              type="button"
              onClick={runPrediction}
              disabled={isLoading}
              className={`w-full inline-flex items-center justify-center px-4 py-2.5 
                          rounded-lg text-sm font-medium transition
                          ${
                            isLoading
                              ? "bg-blue-700/40 text-blue-200 cursor-not-allowed"
                              : "bg-gradient-to-r from-blue-500 to-blue-400 hover:from-blue-400 hover:to-blue-300 text-white shadow-lg shadow-blue-500/30"
                          }`}
            >
              {isLoading ? "Running prediction…" : "Run AI Prediction"}
            </button>
          </div>

          {risk !== null && (
            <div className="w-full mt-5 pt-4 border-t border-gray-800/80">
              <button
                type="button"
                onClick={() => setShowTechDetails(!showTechDetails)}
                className="w-full flex items-center justify-between text-xs text-gray-300 hover:text-white cursor-pointer"
              >
                <span>Technical details</span>
                <span className="text-gray-400">
                  Latest raw score {risk.toFixed(3)} (0–1) {showTechDetails ? "▴" : "▾"}
                </span>
              </button>
              {showTechDetails && (
                <p className="text-[11px] text-gray-500 mt-2 text-left">
                  Model probability: {risk.toFixed(4)} • Analysis window: {selectedDays} days
                </p>
              )}
            </div>
          )}

          <p className="text-[11px] text-gray-500 mt-4 text-center">
            This is an estimate from your wearable data, not a medical diagnosis. If poor sleep is
            affecting your days, talk to a doctor.
          </p>

          {/* Insufficient Data Popup Modal */}
          {insufficientModalOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4">
              <div className="w-full max-w-sm bg-gray-900 border border-gray-800 rounded-2xl p-6 text-center shadow-2xl">
                <ExclamationTriangleIcon className="w-10 h-10 text-amber-400 mx-auto mb-3" />
                <h3 className="text-lg font-semibold text-white mb-2">Insufficient Data</h3>
                <p className="text-sm text-gray-300 leading-relaxed mb-5">
                  You need {selectedDays} nights of sleep data for a {selectedDays}-day analysis.
                  Currently you have {nightsWithData} of {selectedDays} nights.
                </p>
                <button
                  type="button"
                  onClick={() => setInsufficientModalOpen(false)}
                  className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium transition cursor-pointer"
                >
                  OK
                </button>
              </div>
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
};

export default AI;
