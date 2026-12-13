import React from "react";
import { Composition } from "remotion";
import { DEFAULT_RECAP_PROPS, DynamicRecapProps, DynamicRecapReel } from "./DynamicRecapReel";

export const RemotionRoot: React.FC = () => {
  return (
    <Composition<DynamicRecapProps>
      id="DynamicRecapReel"
      component={DynamicRecapReel}
      defaultProps={DEFAULT_RECAP_PROPS}
      calculateMetadata={({ props }) => ({
        durationInFrames: Math.max(90, props.durationInFrames || 450),
        fps: props.fps || 30,
        width: 1080,
        height: 1920,
      })}
      durationInFrames={450}
      fps={30}
      width={1080}
      height={1920}
    />
  );
};
