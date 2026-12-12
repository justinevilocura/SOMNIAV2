import mongoose from 'mongoose';

const weeklyAssessmentSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'user', required: true, index: true },
    dateRange: { type: String, required: true },
    q1Nights: { type: Number, required: true },
    q2Nights: { type: Number, required: true },
    q3Nights: { type: Number, required: true },
    q4Daytime: { type: String, required: true },
    q5Duration: { type: String, required: true },
    q6Environment: { type: String, required: true },
    submittedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

const WeeklyAssessment =
  mongoose.models.WeeklyAssessment || mongoose.model('WeeklyAssessment', weeklyAssessmentSchema);
export default WeeklyAssessment;
