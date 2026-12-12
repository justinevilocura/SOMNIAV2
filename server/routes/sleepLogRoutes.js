import express from 'express';
import userAuth from '../middleware/userAuth.js';
import SleepLog from '../models/sleepLogModel.js';
import WeeklyAssessment from '../models/weeklyAssessmentModel.js';

const sleepLogRouter = express.Router();

// Save or update a daily sleep log
sleepLogRouter.post('/', userAuth, async (req, res) => {
  try {
    const userId = req.user?._id || req.userId || req.body.userId;
    if (!userId) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }

    const {
      date,
      bedtime,
      wakeTime,
      totalDurationMinutes,
      durationFormatted,
      sleepQuality,
      stressLevel,
      difficultyFallingAsleep,
      wakeUpCount,
      difficultyFallingAsleepAgain,
      timeToFallAsleepAgain,
      notes,
    } = req.body;

    if (!difficultyFallingAsleep || !wakeUpCount) {
      return res.status(400).json({
        success: false,
        message: 'Please answer all required sleep log questions.',
      });
    }

    const logDate = new Date(date);
    const startOfDay = new Date(logDate);
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date(logDate);
    endOfDay.setHours(23, 59, 59, 999);

    const saved = await SleepLog.findOneAndUpdate(
      { user: userId, date: { $gte: startOfDay, $lte: endOfDay } },
      {
        user: userId,
        date: logDate,
        bedtime: new Date(bedtime),
        wakeTime: new Date(wakeTime),
        totalDurationMinutes,
        durationFormatted,
        sleepQuality,
        stressLevel,
        difficultyFallingAsleep,
        wakeUpCount,
        difficultyFallingAsleepAgain: difficultyFallingAsleepAgain || null,
        timeToFallAsleepAgain: timeToFallAsleepAgain || null,
        notes: notes || '',
      },
      { upsert: true, new: true }
    );

    return res.status(201).json({ success: true, data: saved });
  } catch (err) {
    console.error('[SleepLog] Save error:', err);
    return res.status(500).json({ success: false, message: 'Failed to save sleep log.' });
  }
});

// Get user's sleep logs
sleepLogRouter.get('/', userAuth, async (req, res) => {
  try {
    const userId = req.user?._id || req.userId;
    const logs = await SleepLog.find({ user: userId }).sort({ date: -1 }).limit(30);
    return res.json({ success: true, data: logs });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load sleep logs.' });
  }
});

// Save weekly sleep assessment
sleepLogRouter.post('/weekly-assessment', userAuth, async (req, res) => {
  try {
    const userId = req.user?._id || req.userId || req.body.userId;
    if (!userId) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }

    const { dateRange, q1Nights, q2Nights, q3Nights, q4Daytime, q5Duration, q6Environment, submittedAt } =
      req.body;

    const saved = await WeeklyAssessment.create({
      user: userId,
      dateRange,
      q1Nights,
      q2Nights,
      q3Nights,
      q4Daytime,
      q5Duration,
      q6Environment,
      submittedAt: submittedAt ? new Date(submittedAt) : new Date(),
    });

    return res.status(201).json({ success: true, data: saved });
  } catch (err) {
    console.error('[WeeklyAssessment] Save error:', err);
    return res.status(500).json({ success: false, message: 'Failed to save weekly assessment.' });
  }
});

// Get user's weekly assessments
sleepLogRouter.get('/weekly-assessment', userAuth, async (req, res) => {
  try {
    const userId = req.user?._id || req.userId;
    const list = await WeeklyAssessment.find({ user: userId }).sort({ submittedAt: -1 }).limit(12);
    return res.json({ success: true, data: list });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load weekly assessments.' });
  }
});

export default sleepLogRouter;
