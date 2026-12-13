import React from "react";
import { AbsoluteFill, Audio, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { ChalkRobot25D, RobotExpression } from "./ChalkRobot25D";

export interface WordTiming {
  text: string;
  startFrame: number;
  endFrame: number;
}

export interface RecapBeat {
  index: number;
  text: string;
  diagramStep: number;
  robotMood: RobotExpression;
  startFrame: number;
  endFrame: number;
}

export interface RecapCard {
  icon: string;
  badge?: string;
  label: string;
  detail: string;
  accent: string;
}

export interface DynamicRecapProps {
  reelId: string;
  language: "en" | "ar";
  tag: string;
  headline: string;
  subline: string;
  segmentRange: string;
  examRule: string;
  cards: RecapCard[];
  audioFile: string;
  fps: number;
  durationInFrames: number;
  beats: RecapBeat[];
  words: WordTiming[];
  amplitudes: number[];
}

export const DEFAULT_RECAP_PROPS: DynamicRecapProps = {
  reelId: "sample-recap",
  language: "en",
  tag: "⚡ AI EXAM RECAP · VIDEOMIND",
  headline: "Concept Quick Recap",
  subline: "Key Exam Points Made Simple",
  segmentRange: "0:00–0:45",
  examRule: "RULE: Review the 3 steps above to lock this concept in!",
  cards: [
    { icon: "⚡", badge: "STEP 1", label: "Core Idea", detail: "Main concept explained clearly.", accent: "#38bdf8" },
    { icon: "🔬", badge: "STEP 2", label: "How It Works", detail: "Mechanism & visual logic.", accent: "#fde047" },
    { icon: "✅", badge: "EXAM KEY", label: "Exam Trick", detail: "Watch out for common traps!", accent: "#4ade80" },
  ],
  audioFile: "",
  fps: 30,
  durationInFrames: 450,
  beats: [
    { index: 0, text: "Step one", diagramStep: 0, robotMood: "curious", startFrame: 10, endFrame: 140 },
    { index: 1, text: "Step two", diagramStep: 1, robotMood: "friendly", startFrame: 150, endFrame: 290 },
    { index: 2, text: "Step three", diagramStep: 2, robotMood: "excited", startFrame: 300, endFrame: 430 },
  ],
  words: [],
  amplitudes: [],
};

interface Waypoint {
  x: number;
  y: number;
  lookX: number;
  lookY: number;
  beamX: number;
  beamY: number;
  showBeam: boolean;
}

const LTR_WAYPOINTS: Waypoint[] = [
  { x: 865, y: 515, lookX: -0.75, lookY: 0.05, beamX: 430, beamY: 530, showBeam: true },
  { x: 185, y: 950, lookX: 0.75, lookY: -0.05, beamX: 540, beamY: 880, showBeam: true },
  { x: 875, y: 1360, lookX: -0.65, lookY: -0.25, beamX: 460, beamY: 1210, showBeam: true },
];

const RTL_WAYPOINTS: Waypoint[] = [
  { x: 205, y: 515, lookX: 0.75, lookY: 0.05, beamX: 640, beamY: 530, showBeam: true },
  { x: 885, y: 950, lookX: -0.75, lookY: -0.05, beamX: 520, beamY: 880, showBeam: true },
  { x: 205, y: 1360, lookX: 0.65, lookY: -0.25, beamX: 620, beamY: 1210, showBeam: true },
];

function beatSpring(frame: number, fps: number, beats: RecapBeat[], idx: number, delay = 0): number {
  const b = beats[idx];
  if (!b || frame < b.startFrame + delay) return 0;
  return spring({
    frame: frame - (b.startFrame + delay),
    fps,
    config: { damping: 14, stiffness: 110 },
  });
}

function drawDash(frame: number, startFrame: number, durFrames: number, totalLength: number): number {
  return interpolate(frame, [startFrame, startFrame + durFrames], [totalLength, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
}

function getRobotPose(frame: number, fps: number, beats: RecapBeat[], isRtl: boolean) {
  const waypoints = isRtl ? RTL_WAYPOINTS : LTR_WAYPOINTS;
  const evalAt = (f: number) => {
    let currIdx = 0;
    for (let i = 0; i < beats.length; i++) {
      if (f >= beats[i].startFrame) currIdx = i;
    }
    const prevIdx = Math.max(0, currIdx - 1);
    const currWp = waypoints[Math.min(currIdx, waypoints.length - 1)];
    const prevWp = waypoints[Math.min(prevIdx, waypoints.length - 1)];
    const mood: RobotExpression = beats[currIdx]?.robotMood || "friendly";
    if (currIdx === 0) return { x: currWp.x, y: currWp.y, wp: currWp, mood };
    const t = spring({
      frame: Math.max(0, f - beats[currIdx].startFrame),
      fps,
      config: { damping: 16, stiffness: 55 },
    });
    return {
      x: interpolate(t, [0, 1], [prevWp.x, currWp.x]),
      y: interpolate(t, [0, 1], [prevWp.y, currWp.y]),
      wp: currWp,
      mood,
    };
  };
  const now = evalAt(frame);
  const prev = evalAt(Math.max(0, frame - 1));
  return { x: now.x, y: now.y, vx: now.x - prev.x, wp: now.wp, mood: now.mood };
}

export const DynamicRecapReel: React.FC<DynamicRecapProps> = (props) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const isRtl = props.language === "ar";
  const beats = props.beats || [];
  const cards = (props.cards || []).slice(0, 3);
  const words = props.words || [];
  const amplitudes = props.amplitudes || [];

  const amplitude = amplitudes[Math.min(frame, Math.max(0, amplitudes.length - 1))] ?? 0;
  const pose = getRobotPose(frame, fps, beats, isRtl);
  const underlineOffset = drawDash(frame, 5, 34, 680);

  let activeBeatIdx = 0;
  for (let i = 0; i < beats.length; i++) {
    if (frame >= beats[i].startFrame) activeBeatIdx = i;
  }

  let currentWordIdx = -1;
  for (let i = 0; i < words.length; i++) {
    if (frame >= words[i].startFrame) currentWordIdx = i;
  }
  const chunkSize = 6;
  const chunkStart = currentWordIdx >= 0 ? Math.floor(currentWordIdx / chunkSize) * chunkSize : 0;
  const visibleWords = words.slice(chunkStart, chunkStart + chunkSize);

  const ruleSpring = beatSpring(frame, fps, beats, Math.min(2, Math.max(0, beats.length - 1)), 12);
  const fontStack = isRtl
    ? "'Cairo', 'Tahoma', 'Segoe UI', system-ui, sans-serif"
    : "'Segoe UI', 'Inter', system-ui, sans-serif";

  return (
    <AbsoluteFill
      style={{
        background: "radial-gradient(circle at 46% 32%, #1d3c31 0%, #11261e 56%, #091510 100%)",
        overflow: "hidden",
        fontFamily: fontStack,
      }}
    >
      {props.audioFile ? <Audio src={staticFile(props.audioFile)} /> : null}

      <svg width="1080" height="1920" viewBox="0 0 1080 1920" style={{ position: "absolute", inset: 0 }}>
        <defs>
          <filter id="dynChalk" x="-5%" y="-5%" width="110%" height="110%">
            <feTurbulence type="fractalNoise" baseFrequency="0.65" numOctaves="2" result="noise" />
            <feDisplacementMap in="SourceGraphic" in2="noise" scale="1.8" />
          </filter>
        </defs>

        <ellipse cx="300" cy="480" rx="340" ry="220" fill="#ffffff" fillOpacity="0.025" />
        <ellipse cx="780" cy="1120" rx="360" ry="240" fill="#ffffff" fillOpacity="0.02" />
        <g stroke="rgba(255,255,255,0.03)" strokeWidth="2">
          {Array.from({ length: 24 }).map((_, i) => (
            <line key={`h-${i}`} x1="0" y1={i * 80} x2="1080" y2={i * 80} />
          ))}
        </g>

        <rect x="0" y="0" width="1080" height="18" fill="#5c3a21" />
        <rect x="0" y="18" width="1080" height="5" fill="#3a2312" />

        {/* Top Header Block (supports LTR & RTL cleanly via foreignObject) */}
        <foreignObject x="60" y="115" width="960" height="250">
          <div style={{ direction: isRtl ? "rtl" : "ltr", textAlign: isRtl ? "right" : "left" }}>
            <div
              style={{
                display: "inline-block",
                padding: "10px 26px",
                borderRadius: 999,
                background: "rgba(245, 158, 11, 0.20)",
                border: "2.5px solid #fbbf24",
                color: "#fde68a",
                fontSize: 24,
                fontWeight: 800,
                marginBottom: 18,
              }}
            >
              {props.tag}
            </div>
            <div
              style={{
                color: "#fde047",
                fontSize: 56,
                fontWeight: 900,
                lineHeight: 1.15,
                textShadow: "0 2px 12px rgba(0,0,0,0.45)",
              }}
            >
              {props.headline}
            </div>
            <div style={{ color: "#d1fae5", fontSize: 29, fontWeight: 700, opacity: 0.92, marginTop: 14 }}>
              {props.subline} · {props.segmentRange}
            </div>
          </div>
        </foreignObject>

        <path
          d={isRtl ? "M 1020 300 Q 680 288 340 300" : "M 60 300 Q 400 288 740 300"}
          fill="none"
          stroke="#fde047"
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray="680"
          strokeDashoffset={underlineOffset}
          filter="url(#dynChalk)"
        />

        {/* 3 Animated Concept Cards */}
        {cards.map((card, i) => {
          const sp = beatSpring(frame, fps, beats, i);
          const isCurrent = activeBeatIdx === i;
          const yTop = 408 + i * 282;
          const cardX = isRtl ? (i === 1 ? 64 : 306) : i === 1 ? 306 : 64;
          const cardW = 710;
          const borderDash = drawDash(frame, beats[i]?.startFrame ?? 10, 32, 2000);
          const accent = card.accent || "#38bdf8";

          return (
            <g key={i} opacity={sp} transform={`translate(0 ${(1 - sp) * 32})`}>
              <rect
                x={cardX}
                y={yTop}
                width={cardW}
                height="242"
                rx="28"
                fill={isCurrent ? "rgba(255, 255, 255, 0.09)" : "rgba(0, 0, 0, 0.24)"}
                stroke={accent}
                strokeWidth={isCurrent ? "5" : "3"}
                strokeDasharray="2000"
                strokeDashoffset={borderDash}
                filter="url(#dynChalk)"
              />
              <foreignObject x={cardX + 28} y={yTop + 20} width={cardW - 56} height="206">
                <div style={{ direction: isRtl ? "rtl" : "ltr", textAlign: isRtl ? "right" : "left" }}>
                  {card.badge ? (
                    <div
                      style={{
                        display: "inline-block",
                        padding: "5px 18px",
                        borderRadius: 999,
                        background: `${accent}33`,
                        border: `2px solid ${accent}`,
                        color: accent,
                        fontSize: 20,
                        fontWeight: 900,
                        marginBottom: 12,
                      }}
                    >
                      {card.badge}
                    </div>
                  ) : null}
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 14,
                      color: "#ffffff",
                      fontSize: 33,
                      fontWeight: 900,
                      lineHeight: 1.2,
                    }}
                  >
                    <span style={{ fontSize: 38 }}>{card.icon || "⚡"}</span>
                    <span>{card.label}</span>
                  </div>
                  <div
                    style={{
                      color: "#e2f5ec",
                      fontSize: 26,
                      fontWeight: 600,
                      lineHeight: 1.32,
                      marginTop: 10,
                    }}
                  >
                    {card.detail}
                  </div>
                </div>
              </foreignObject>
            </g>
          );
        })}

        {/* Golden Exam Rule Banner */}
        <g opacity={ruleSpring} transform={`translate(0 ${(1 - ruleSpring) * 24})`}>
          <rect
            x={isRtl ? 385 : 60}
            y="1282"
            width="635"
            height="122"
            rx="24"
            fill="rgba(250, 204, 21, 0.14)"
            stroke="#fde047"
            strokeWidth="4"
            strokeDasharray="14 8"
            filter="url(#dynChalk)"
          />
          <foreignObject x={isRtl ? 407 : 82} y="1298" width="592" height="92">
            <div
              style={{
                direction: isRtl ? "rtl" : "ltr",
                textAlign: isRtl ? "right" : "left",
                color: "#fef08a",
                fontSize: 26,
                fontWeight: 800,
                lineHeight: 1.32,
              }}
            >
              ★ {props.examRule}
            </div>
          </foreignObject>
        </g>

        <ChalkRobot25D
          x={pose.x}
          y={pose.y}
          vx={pose.vx}
          frame={frame}
          amplitude={amplitude}
          expression={pose.mood}
          lookX={pose.wp.lookX}
          lookY={pose.wp.lookY}
          beamTargetX={pose.wp.beamX}
          beamTargetY={pose.wp.beamY}
          showBeam={pose.wp.showBeam}
          scale={1.04}
        />
      </svg>

      {/* Rolling Word-Highlighted Captions (LTR or RTL) */}
      {visibleWords.length > 0 && currentWordIdx >= 0 && (
        <div
          style={{
            position: "absolute",
            left: isRtl ? 140 : 52,
            right: isRtl ? 52 : 165,
            bottom: 170,
            direction: isRtl ? "rtl" : "ltr",
            background: "rgba(9, 17, 14, 0.90)",
            border: "2.5px solid rgba(251, 191, 36, 0.45)",
            borderRadius: 24,
            padding: "20px 26px",
            display: "flex",
            flexWrap: "wrap",
            gap: "6px 12px",
            alignItems: "center",
            boxShadow: "0 18px 40px rgba(0, 0, 0, 0.55)",
          }}
        >
          {visibleWords.map((w, idx) => {
            const globalIdx = chunkStart + idx;
            const isActive = globalIdx === currentWordIdx;
            return (
              <span
                key={globalIdx}
                style={{
                  fontSize: 36,
                  fontWeight: 800,
                  lineHeight: 1.25,
                  color: isActive ? "#fde047" : "#f8fafc",
                  background: isActive ? "rgba(250, 204, 21, 0.20)" : "transparent",
                  padding: isActive ? "2px 10px" : "2px 3px",
                  borderRadius: 10,
                }}
              >
                {w.text}
              </span>
            );
          })}
        </div>
      )}
    </AbsoluteFill>
  );
};
