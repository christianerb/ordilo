import { useId } from "react";
import { StyleSheet, View } from "react-native";
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from "react-native-svg";

import { OrdiloCharacter } from "./ordilo-character";
import { colors } from "../theme/tokens";

const decorative = {
  accessible: false,
  accessibilityElementsHidden: true,
  importantForAccessibility: "no-hide-descendants",
  pointerEvents: "none",
} as const;

export function PaperWash() {
  const id = "wash" + useId().replace(/[^a-zA-Z0-9]/g, "");
  return (
    <View {...decorative} style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%">
        <Defs>
          <RadialGradient id={id} cx="12%" cy="0%" rx="100%" ry="62%">
            <Stop
              offset="0"
              stopColor={colors.harborBlue}
              stopOpacity={0.095}
            />
            <Stop offset="1" stopColor={colors.harborBlue} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

export function BrushStroke() {
  return (
    <View {...decorative} style={styles.stroke}>
      <Svg width={108} height={12} viewBox="0 0 108 12">
        <Path
          d="M2 8 Q47 -2 105 5 Q108 6 104 7 Q54 4 5 11 Z"
          fill={colors.warmApricotLight}
        />
        <Path
          d="M13 7 Q60 0 95 6"
          stroke={colors.warmApricot}
          strokeWidth={1.6}
          strokeLinecap="round"
          fill="none"
        />
      </Svg>
    </View>
  );
}

function Letter() {
  return (
    <G
      transform="rotate(-12 158 51)"
      stroke={colors.harborBlue}
      strokeWidth={1.7}
      strokeLinejoin="round"
    >
      <Rect
        x={126}
        y={31}
        width={66}
        height={46}
        rx={6}
        fill={colors.warmWhite}
      />
      <Path d="M128 74 L153 53 M190 74 L166 53" stroke={colors.mistLight} />
      <Path
        d="M127 34 L155 55 Q159 58 163 55 L191 34"
        fill={colors.washApricot}
      />
      <Path
        d="M159 51 C153 44 144 54 159 62 C174 54 165 44 159 51Z"
        fill={colors.warmApricot}
        stroke="none"
      />
    </G>
  );
}

export function FamilyArt({ letter = false }: { letter?: boolean }) {
  return (
    <View {...decorative} style={styles.scene}>
      <Svg width={240} height={142} viewBox="0 0 240 142">
        <Ellipse
          cx={115}
          cy={76}
          rx={84}
          ry={55}
          fill={colors.washSageSoft}
          transform="rotate(-12 115 76)"
        />
        <Circle
          cx={letter ? 162 : 141}
          cy={51}
          r={44}
          fill={colors.washApricot}
        />
        <Ellipse
          cx={114}
          cy={124}
          rx={73}
          ry={6}
          fill={colors.harborBlue}
          opacity={0.09}
        />
        {letter ? (
          <>
            <Path
              d="M190 56 Q226 48 222 26 C219 10 200 20 213 30 Q222 37 237 27"
              stroke={colors.harborBlue}
              strokeWidth={1.5}
              strokeDasharray="3 5"
              strokeLinecap="round"
              fill="none"
            />
            <Letter />
          </>
        ) : (
          <Path
            d="M132 28 C119 12 103 34 132 49 C161 34 145 12 132 28Z"
            fill={colors.warmApricot}
          />
        )}
        <Path
          d="M47 24 Q48 34 57 35 Q48 36 47 46 Q46 36 37 35 Q46 34 47 24Z"
          fill={colors.warmApricot}
        />
        <Circle cx={66} cy={17} r={3} fill={colors.warmApricotLight} />
      </Svg>
      <View style={styles.parent}>
        <OrdiloCharacter size={109} animated={false} />
      </View>
      {!letter ? (
        <View style={styles.child}>
          <OrdiloCharacter size={68} animated={false} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  scene: { width: 240, height: 142, alignSelf: "center" },
  parent: { position: "absolute", left: 36, top: 33 },
  child: {
    position: "absolute",
    left: 126,
    top: 67,
    transform: [{ scaleX: -1 }],
  },
  stroke: { alignSelf: "center", marginTop: -14 },
});
