<p align="center">
  <img src="https://cit.edu/wp-content/uploads/2023/07/cit-logo.png" alt="CIT LOGO" />
</p>

<h1 align="center">SOMNiA 2.0</h1>
<p align="center">
  <strong>AI-Powered Sleep Monitoring, Wearable Analytics & Insomnia Risk Prediction Platform</strong>
</p>

---

## 📘 Project Description

**SOMNiA 2.0** is a centralized web and mobile platform developed by a team of four **Information Technology (IT)** students at **Cebu Institute of Technology – University (College of Computer Studies)** as part of their IT capstone and undergraduate research.

SOMNiA consolidates sleep and physiological data from **Android Health Connect** and **Apple HealthKit**, standardizes and cleans multi-source wearable records, and uses a hybrid **PyTorch 1D-CNN + LSTM (`InsomniaNet`)** model alongside clinical heuristic calibration to detect early indicators of **insomnia risk** and **burnout**.

### Core Objectives
- Deliver a fully functional cross-platform **Web**, **Android**, and **iOS** sleep-health ecosystem.
- Support academic research through standardized, real-world wearable data collection and cleaning.
- Provide actionable insights into users' sleep architecture, sleep debt, stress levels, and insomnia risk.

---

## 🌐 Deployment & Repository Branches

- **Live Web App:** https://somniav-2.vercel.app/

| Component | Platform / Branch | Notes |
| :--- | :--- | :--- |
| **Web Client** | `main` branch (Vercel) | [somniav-2.vercel.app](https://somniav-2.vercel.app/) — React 19 + Vite 6 + Tailwind CSS 4 + Recharts |
| **Backend API** | `main` branch (Railway) | Node.js (ESM) + Express 5 + MongoDB (Mongoose) |
| **AI Microservice** | `main` branch (FastAPI) | Python + FastAPI + PyTorch (`InsomniaNet` CNN-LSTM) |
| **Mobile (Android)** | `android` branch (Expo / EAS APK) | React Native + Expo SDK 53 + Android Health Connect |
| **Mobile (iOS)** | `ios` branch (Xcode / TestFlight) | React Native + Expo SDK 53 + Apple HealthKit |

> **Note:** Use the **`android`** branch for Android builds/development and the **`ios`** branch for Apple iOS builds/development.

---

## ✨ Key Features

- **Authentication & Security:** Email/Password registration & login, Google OAuth 2.0 (Web & Android), 6-digit email OTP verification, password reset, and mobile Account & Privacy management (Change Password & Delete Account).
- **Wearable Health Sync:** Automatic permission handling and cloud sync for sleep stages (`Awake`, `Light`, `Deep`, `REM`), heart rate, steps, exercise sessions, blood pressure, and SpO₂.
- **Dashboards & Analytics:**
  - **Mobile:** Home Dashboard, Sleep Overview (Recovery Score, Sleep Risk, Sleep Debt), Sleep Reports (Weekly Summary, Self-Reported Stress Level, Stage Breakdown, Sleep Insights), Burnout & Fatigue Engine, Scheduler, Sleep Log & Weekly Assessment, Sleep Diary, and Personalized Sleep Recommendations.
  - **Web:** Health Overview, Sleep History & Weekly Pattern Analysis (`Last 7 days` / `Previous 7 days`), Statistical Sleep Metrics (Weekly, Monthly, Yearly), and Sleep Tips.
- **AI Insomnia Risk Prediction:** Selectable **7-, 14-, or 30-day** analysis windows, risk progress bar (**Low**, **Moderate**, **High**), raw confidence score (`0.000–1.000`), and **Insomnia Risk History** chart & table.
- **Proactive Notifications:** Local scheduled bedtime reminders, daily sync reminders, recovery tips, and Sleep Debt Wellness Alerts with customizable preferences.

---

## 🚀 How to Run Locally

### 1. Backend, Web & AI Services
Open separate terminal instances for each service:

#### Backend (`server/`)
```bash
cd server
npm install
npm run server
```

#### Web Client (`client/`)
```bash
cd client
npm install
npm run dev
```

#### AI Service (`ai_service/`)
```bash
cd ai_service
python -m venv venv

# On Windows (PowerShell/CMD):
venv\Scripts\activate
# On Mac/Linux:
source venv/bin/activate

pip install -r requirements.txt
uvicorn app.main:app --reload
```

---

### 2. Mobile App (Android)
> **Prerequisite:** Ensure your backend services (`server` and `ai_service`) or deployed URLs are reachable before starting the mobile app.

1. Switch to the Android branch:
   ```bash
   git checkout android
   ```
2. Open **Android Studio → Device Manager** and launch your Android Emulator (or connect a physical Android phone with **USB Debugging** enabled).
3. Install dependencies and run the app:
   ```bash
   cd mobile
   npm install
   JAVA_HOME="C:/Program Files/Android/Android Studio/jbr" npm run android
   ```
   *(If the development build is already installed on your device/emulator, run `npx expo start --dev-client` for fast refresh.)*

---

### 3. Mobile App (iOS — macOS Only)
1. Switch to the iOS branch and install dependencies:
   ```bash
   git checkout ios
   cd mobile
   npm install
   cd ios && pod install && cd ..
   ```
2. Build and run on a connected physical iPhone (required for Apple HealthKit):
   ```bash
   npx expo run:ios --device --configuration Release
   ```

---

## 👥 Team Members

| Developer | Role |
| :--- | :--- |
| **Acero, Ryle Fritz T.** | Front-End Developer (Mobile) |
| **Unabia, Frances Lghe P.** | Front-End Developer (Mobile) |
| **Vilocura, Justine C.** | Full Stack Developer |
| **Yungco, Riggy Maryl L.** | Front-End Developer (Mobile) |
