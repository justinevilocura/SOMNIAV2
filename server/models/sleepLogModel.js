import mongoose from 'mongoose';

const sleepLogSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'user', required: true, index: true },
    date: { type: Date, required: true },
    bedtime: { type: Date, required: true },
    wakeTime: { type: Date, required: true },
    totalDurationMinutes: { type: Number, required: true },
    durationFormatted: { type: String, required: true },
    sleepQuality: { type: String, required: true },
    stressLevel: { type: String, required: true },
    difficultyFallingAsleep: { type: String, enum: ['Yes', 'No'], required: true },
    wakeUpCount: { type: String, enum: ['0', '1', '2', '3', '4+'], required: true },
    difficultyFallingAsleepAgain: { type: String, enum: ['Yes', 'No', null], default: null },
    timeToFallAsleepAgain: { type: String, default: null },
    notes: { type: String, default: '' },
  },
  { timestamps: true }
);

const SleepLog = mongoose.models.SleepLog || mongoose.model('SleepLog', sleepLogSchema);
export default SleepLog;
