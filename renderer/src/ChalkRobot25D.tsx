import React from "react";

export type RobotExpression = "friendly" | "excited" | "curious" | "worried";

interface ChalkRobot25DProps {
  x: number;           // Center X on 1080x1920 chalkboard
  y: number;           // Center Y on 1080x1920 chalkboard
  vx: number;          // Horizontal velocity for natural 2.5D flight banking tilt
  frame: number;
  amplitude: number;   // 0..1 precomputed Kokoro-82M loudness
  expression: RobotExpression;
  lookX: number;       // -1 (look left) .. +1 (look right)
  lookY: number;       // -1 (look up) .. +1 (look down)
  beamTargetX?: number;
  beamTargetY?: number;
  showBeam?: boolean;
  scale?: number;
}

/**
 * Glossy 2.5D Floating AI Study Robot ("Laqta-Bot")
 *  - Smooth 3D ceramic radial shading + cyan hover thruster + floating articulated mini-hands
 *  - Flies smoothly around the chalkboard, leaning naturally into turns (vx)
 *  - Expressive glossy dark visor with animated glowing LED eyes (blinking, ^ ^ excited, worried, looking)
 *  - Frame-accurate Kokoro-82M LED talking mouth synced to every syllable
 */
export const ChalkRobot25D: React.FC<ChalkRobot25DProps> = ({
  x,
  y,
  vx,
  frame,
  amplitude,
  expression,
  lookX,
  lookY,
  beamTargetX,
  beamTargetY,
  showBeam = false,
  scale = 1.0,
}) => {
  // Organic floating hover bob + speech excitement bounce
  const hoverY = Math.sin(frame * 0.11) * 9 - amplitude * 6;
  // Natural flight banking tilt into horizontal movement
  const bankDeg = Math.max(-18, Math.min(18, vx * 1.15)) + Math.sin(frame * 0.08) * 2.2;

  // Natural blinking every ~105 frames (~3.5s)
  const blinkMod = frame % 105;
  const isBlinking = blinkMod >= 99 && blinkMod <= 103;

  // Visor parallax offset (2.5D head turn look)
  const visorX = lookX * 14;
  const visorY = lookY * 8;

  // Thruster flame pulse
  const flameScale = 0.85 + Math.sin(frame * 0.45) * 0.2 + amplitude * 0.25;

  // Expressive talking mouth height
  const isTalking = amplitude > 0.07;
  const mouthH = Math.min(20, 4 + amplitude * 22);
  const mouthW = Math.min(34, 18 + amplitude * 18);

  // Cute mini-hand positions
  const leftHandY = 18 + Math.sin(frame * 0.15) * 6 - amplitude * 10;
  const rightHandY = 12 - Math.sin(frame * 0.15) * 6 - (showBeam ? 24 : 0);

  // Hand world position for chalk pointer beam
  const handWorldX = x + (lookX < 0 ? -92 : 92) * scale;
  const handWorldY = y + (hoverY + rightHandY - 12) * scale;

  return (
    <g>
      <defs>
        {/* 2.5D Glossy Pearlescent Ceramic Body Gradient */}
        <radialGradient id="roboBody25D" cx="34%" cy="28%" r="72%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="52%" stopColor="#e2e8f0" />
          <stop offset="86%" stopColor="#94a3b8" />
          <stop offset="100%" stopColor="#64748b" />
        </radialGradient>

        {/* Glossy Curved Black Visor */}
        <linearGradient id="roboVisor" x1="0%" y1="0%" r="100%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#1e293b" />
          <stop offset="45%" stopColor="#090f1a" />
          <stop offset="100%" stopColor="#0f172a" />
        </linearGradient>

        {/* Warm Coral-Orange Accent Headphones (subtle nod to user's first reference!) */}
        <linearGradient id="roboAccent" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#fb7185" />
          <stop offset="100%" stopColor="#e11d48" />
        </linearGradient>

        {/* Glowing Cyan Hover Thruster */}
        <radialGradient id="thrusterGlow" cx="50%" cy="20%" r="70%">
          <stop offset="0%" stopColor="#a5f3fc" stopOpacity="0.95" />
          <stop offset="55%" stopColor="#22d3ee" stopOpacity="0.65" />
          <stop offset="100%" stopColor="#06b6d4" stopOpacity="0" />
        </radialGradient>

        <filter id="roboShadow" x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="0" dy="16" stdDeviation="14" floodColor="#020617" floodOpacity="0.58" />
        </filter>
        <filter id="ledGlow" x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="3.5" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* Soft Glowing Chalk-Laser Pinpoint Beam from Robot's Mini-Hand to Diagram! */}
      {showBeam && beamTargetX !== undefined && beamTargetY !== undefined && (
        <g opacity={0.65 + amplitude * 0.3}>
          <line
            x1={handWorldX}
            y1={handWorldY}
            x2={beamTargetX}
            y2={beamTargetY}
            stroke="#fde047"
            strokeWidth="4.5"
            strokeDasharray="10 10"
            strokeLinecap="round"
            filter="url(#ledGlow)"
          />
          <circle
            cx={beamTargetX}
            cy={beamTargetY}
            r={16 + Math.sin(frame * 0.25) * 4}
            fill="rgba(253, 224, 71, 0.22)"
            stroke="#fde047"
            strokeWidth="3.5"
            filter="url(#ledGlow)"
          />
        </g>
      )}

      {/* MAIN FLOATING 2.5D ROBOT */}
      <g transform={`translate(${x} ${y + hoverY}) rotate(${bankDeg}) scale(${scale})`} filter="url(#roboShadow)">
        {/* Hover Thruster Energy Cone */}
        <g transform={`translate(0 112) scale(1 ${flameScale})`}>
          <ellipse cx="0" cy="18" rx="34" ry="34" fill="url(#thrusterGlow)" />
          <ellipse cx="0" cy="0" rx="22" ry="7" fill="#67e8f9" filter="url(#ledGlow)" />
        </g>

        {/* Rounded 2.5D Floating Torso Capsule */}
        <path
          d="M -52 30 C -56 88 -32 114 0 114 C 32 114 56 88 52 30 C 48 14 -48 14 -52 30 Z"
          fill="url(#roboBody25D)"
        />
        {/* Glowing Bio Heart/Core Emblem on Chest */}
        <circle cx="0" cy="64" r="16" fill="#0f172a" stroke="#38bdf8" strokeWidth="3" />
        <circle cx="0" cy="64" r={7 + amplitude * 4} fill="#2dd4bf" filter="url(#ledGlow)" />

        {/* Cute Floating Left Mini-Hand */}
        <g transform={`translate(-84 ${leftHandY}) rotate(${-18 - amplitude * 16})`}>
          <ellipse cx="0" cy="0" rx="18" ry="15" fill="url(#roboBody25D)" stroke="#cbd5e1" strokeWidth="2" />
          <circle cx="-4" cy="-5" r="5" fill="#ffffff" fillOpacity="0.7" />
        </g>

        {/* Cute Floating Right Mini-Hand (with glowing chalk pointer tip!) */}
        <g transform={`translate(${lookX < 0 ? -90 : 90} ${rightHandY}) rotate(${lookX < 0 ? -24 : 24})`}>
          <ellipse cx="0" cy="0" rx="19" ry="15" fill="url(#roboBody25D)" stroke="#cbd5e1" strokeWidth="2" />
          {showBeam && <circle cx={lookX < 0 ? -16 : 16} cy="-8" r="9" fill="#fde047" filter="url(#ledGlow)" />}
        </g>

        {/* Floating Neck Gap Glow */}
        <ellipse cx="0" cy="18" rx="22" ry="5" fill="#22d3ee" fillOpacity="0.65" filter="url(#ledGlow)" />

        {/* ==================== 2.5D SPHERICAL ROBOT HEAD ==================== */}
        <g transform={`translate(0 -46)`}>
          {/* Cute Coral-Red 2.5D Headband + Ear Pods */}
          <path d="M -78 2 C -78 -72 78 -72 78 2" fill="none" stroke="url(#roboAccent)" strokeWidth="14" strokeLinecap="round" />
          <ellipse cx={-80 - visorX * 0.25} cy="4" rx="14" ry="26" fill="url(#roboAccent)" />
          <ellipse cx={80 - visorX * 0.25} cy="4" rx="14" ry="26" fill="url(#roboAccent)" />
          {/* Little glowing antenna */}
          <line x1={-visorX * 0.3} y1="-58" x2={-visorX * 0.4} y2="-82" stroke="#cbd5e1" strokeWidth="5" strokeLinecap="round" />
          <circle cx={-visorX * 0.4} cy="-86" r="9" fill="#fde047" filter="url(#ledGlow)" />

          {/* Main 2.5D Ceramic Head Sphere */}
          <ellipse cx="0" cy="0" rx="78" ry="64" fill="url(#roboBody25D)" />
          {/* Glossy Top Specular Reflection */}
          <ellipse cx="-22" cy="-36" rx="28" ry="11" fill="#ffffff" fillOpacity="0.78" transform="rotate(-14 -22 -36)" />

          {/* Curved Glossy Dark Visor (shifts in 2.5D parallax by visorX, visorY!) */}
          <g transform={`translate(${visorX} ${visorY})`}>
            <rect x="-58" y="-32" width="116" height="68" rx="30" fill="url(#roboVisor)" stroke="#334155" strokeWidth="3.5" />
            {/* Visor Glass Reflection Streak */}
            <path d="M -42 -22 Q 0 -28 40 -22" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="5" strokeLinecap="round" />

            {/* EXPRESSIVE GLOWING LED EYES */}
            <g filter="url(#ledGlow)">
              {isBlinking ? (
                <>
                  <line x1="-34" y1="-4" x2="-12" y2="-4" stroke="#38bdf8" strokeWidth="6" strokeLinecap="round" />
                  <line x1="12" y1="-4" x2="34" y2="-4" stroke="#38bdf8" strokeWidth="6" strokeLinecap="round" />
                </>
              ) : expression === "excited" ? (
                <>
                  {/* Happy ^ ^ eyes! */}
                  <path d="M -36 2 Q -23 -18 -10 2" fill="none" stroke="#4ade80" strokeWidth="7" strokeLinecap="round" />
                  <path d="M 10 2 Q 23 -18 36 2" fill="none" stroke="#4ade80" strokeWidth="7" strokeLinecap="round" />
                </>
              ) : expression === "worried" ? (
                <>
                  {/* Empathetic worried eyes for wilting */}
                  <ellipse cx="-23" cy="-2" rx="10" ry="13" fill="#fb7185" />
                  <ellipse cx="23" cy="-2" rx="10" ry="13" fill="#fb7185" />
                  <line x1="-36" y1="-16" x2="-12" y2="-22" stroke="#fda4af" strokeWidth="5" strokeLinecap="round" />
                  <line x1="12" y1="-22" x2="36" y2="-16" stroke="#fda4af" strokeWidth="5" strokeLinecap="round" />
                </>
              ) : (
                <>
                  {/* Friendly luminous cyan eyes */}
                  <ellipse cx="-23" cy="-4" rx="11" ry={expression === "curious" ? 16 : 14} fill="#38bdf8" />
                  <ellipse cx="23" cy="-4" rx="11" ry={expression === "curious" ? 13 : 14} fill="#38bdf8" />
                  <circle cx="-19" cy="-9" r="3.5" fill="#ffffff" />
                  <circle cx="27" cy="-9" r="3.5" fill="#ffffff" />
                </>
              )}

              {/* Cute Digital Blush Cheeks */}
              <ellipse cx="-42" cy="12" rx="7" ry="4" fill="#fb7185" fillOpacity="0.45" />
              <ellipse cx="42" cy="12" rx="7" ry="4" fill="#fb7185" fillOpacity="0.45" />

              {/* KOKORO-82M AUDIO-DRIVEN LED TALKING MOUTH */}
              {!isTalking ? (
                <path
                  d={expression === "worried" ? "M -12 22 Q 0 15 12 22" : "M -14 16 Q 0 26 14 16"}
                  fill="none"
                  stroke={expression === "excited" ? "#4ade80" : "#67e8f9"}
                  strokeWidth="5"
                  strokeLinecap="round"
                />
              ) : (
                <rect
                  x={-mouthW / 2}
                  y={18 - mouthH / 2}
                  width={mouthW}
                  height={mouthH}
                  rx={mouthH / 2}
                  fill={expression === "excited" ? "#4ade80" : "#67e8f9"}
                />
              )}
            </g>
          </g>
        </g>
      </g>
    </g>
  );
};
