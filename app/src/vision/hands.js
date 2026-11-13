import { FilesetResolver, GestureRecognizer } from '@mediapipe/tasks-vision';

const BASE = import.meta.env.BASE_URL;

// 感知層：MediaPipe Gesture Recognizer（內含 Hand Landmarker 的 21 個關鍵點＋握拳分類）。
// WASM 與模型都從本機載入，不連外網。影像只在記憶體中逐幀處理，不錄影、不存檔。
export class HandTracker {
  constructor(video) {
    this.video = video;
    this.ready = false;
    this.lastVideoTime = -1;
    this.fps = 0;
    this.lastT = 0;
    this.hand = null;
    this.delegate = 'GPU';
  }

  async init() {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 }, facingMode: 'user' },
      audio: false,
    });
    this.video.srcObject = stream;
    await this.video.play();
    const fileset = await FilesetResolver.forVisionTasks(`${BASE}wasm`);
    const make = (delegate) =>
      GestureRecognizer.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: `${BASE}models/gesture_recognizer.task`, delegate },
        runningMode: 'VIDEO',
        numHands: 1,
        minHandDetectionConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
    try {
      this.rec = await make('GPU');
    } catch (e) {
      console.warn('GPU delegate 失敗，改用 CPU', e);
      this.delegate = 'CPU';
      this.rec = await make('CPU');
    }
    this.ready = true;
  }

  // 回傳 null（沒有新影格）或 {present, x, y, wristX, wristY, size, fist, confidence, landmarks}
  // x 已鏡像：使用者往自己的左邊移，x 變小。
  poll(nowMs) {
    if (!this.ready || this.video.readyState < 2 || this.video.currentTime === this.lastVideoTime) return null;
    this.lastVideoTime = this.video.currentTime;
    const res = this.rec.recognizeForVideo(this.video, nowMs);
    if (this.lastT) this.fps += 0.1 * (1000 / Math.max(1, nowMs - this.lastT) - this.fps);
    this.lastT = nowMs;
    const lm = res.landmarks && res.landmarks[0];
    if (!lm) return (this.hand = { present: false, fps: this.fps });
    const wrist = lm[0];
    const mid = lm[9]; // 中指根部
    const tip = lm[8]; // 食指指尖
    const g = res.gestures && res.gestures[0] && res.gestures[0][0];
    const h = res.handedness && res.handedness[0] && res.handedness[0][0];
    this.hand = {
      present: true,
      x: 1 - tip.x,
      y: tip.y,
      wristX: 1 - wrist.x,
      wristY: wrist.y,
      // 手掌大小（腕→中指根）當作距離的代理，用來正規化揮動幅度（Hand 模型沒有肩膀關鍵點）
      size: Math.hypot(wrist.x - mid.x, wrist.y - mid.y),
      fist: !!g && g.categoryName === 'Closed_Fist' && g.score > 0.6,
      confidence: h ? h.score : 0,
      landmarks: lm,
      fps: this.fps,
    };
    return this.hand;
  }
}

export const HAND_EDGES = [
  [0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17],
];
