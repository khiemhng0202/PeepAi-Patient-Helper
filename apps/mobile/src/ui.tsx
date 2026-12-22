import { useEffect, useRef, type ReactNode } from "react";
import { AccessibilityInfo, ActivityIndicator, Animated, Easing, Platform, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { colors, fonts } from "./theme";

// Presentational pieces shared by the patient and caregiver screens.

const ICONS = {
  alert: "M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z",
  bell: "M6 9a6 6 0 1 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9Zm4 11a2.2 2.2 0 0 0 4 0",
  check: "m5 12.5 4.5 4.5L19 7.5",
  back: "m15 5-7 7 7 7",
  chevron: "m9 5 7 7-7 7",
  phone: "M6 3h3l2 5-2.5 1.5a12 12 0 0 0 6 6L16 13l5 2v3a3 3 0 0 1-3 3A15 15 0 0 1 3 6a3 3 0 0 1 3-3Z",
  offline: "M3 3l18 18M8.5 15.5a5 5 0 0 1 7 0M5 12a10 10 0 0 1 4-2.4M19 12a10 10 0 0 0-5-2.7M12 19h.01",
  truck: "M3 6h11v11H3zM14 10h4l3 3.5V17h-7M7 19.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm10 0a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z",
  chat: "M4 5h16v11H9l-5 4V5Zm4 5h.01M12 10h.01M16 10h.01",
  mic: "M12 14.5a3 3 0 0 0 3-3v-5a3 3 0 1 0-6 0v5a3 3 0 0 0 3 3Zm-6.5-3a6.5 6.5 0 0 0 13 0M12 18v3",
  sound: "M4 9.5v5h3.5L12 18V6L7.5 9.5H4Zm11.5-1a5 5 0 0 1 0 7M18 6a8.5 8.5 0 0 1 0 12",
  user: "M12 11.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-8 9a8 8 0 0 1 16 0",
  users: "M9 11.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 9a7 7 0 0 1 14 0M16 4a4 4 0 0 1 0 7.2M18.5 14.5a7 7 0 0 1 3.5 6",
} as const;

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 22, color = colors.fg }: { name: IconName; size?: number; color?: string }) {
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path d={ICONS[name]} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    </View>
  );
}

export type Tone = "danger" | "warn" | "ok" | "info";

const TONES: Record<Tone, { bg: string; fg: string }> = {
  danger: { bg: colors.dangersoft, fg: colors.danger },
  warn: { bg: colors.warnsoft, fg: colors.warn },
  ok: { bg: colors.oksoft, fg: colors.ok },
  info: { bg: colors.infosoft, fg: colors.info },
};

/**
 * One short entrance (180 ms) for feedback that appears after an action.
 * Content is shown at once when the user asks for reduced motion.
 */
export function Enter({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let live = true;
    const show = (reduce: boolean) => {
      if (!live) return;
      if (reduce) v.setValue(1);
      else Animated.timing(v, { toValue: 1, duration: 180, easing: Easing.out(Easing.quad), useNativeDriver: Platform.OS !== "web" }).start();
    };
    AccessibilityInfo.isReduceMotionEnabled().then(show, () => show(true));
    return () => {
      live = false;
    };
  }, [v]);
  const translateY = v.interpolate({ inputRange: [0, 1], outputRange: [6, 0] });
  return <Animated.View style={[style, { opacity: v, transform: [{ translateY }] }]}>{children}</Animated.View>;
}

/** Status is always words plus colour, never colour alone. */
export function Chip({ tone, icon, children }: { tone: Tone; icon: IconName; children: string }) {
  const c = TONES[tone];
  return (
    <View style={[styles.chip, { backgroundColor: c.bg }]}>
      <Icon name={icon} size={16} color={c.fg} />
      <Text style={[styles.chipText, { color: c.fg }]}>{children}</Text>
    </View>
  );
}

/** Feedback message; read out by screen readers when it appears. */
export function Notice({ tone, icon, children, style }: { tone: Tone; icon: IconName; children: string; style?: StyleProp<ViewStyle> }) {
  const c = TONES[tone];
  return (
    <Enter style={style}>
      <View
        style={[styles.notice, { backgroundColor: c.bg, borderColor: c.fg }]}
        accessibilityRole={tone === "danger" ? "alert" : undefined}
        accessibilityLiveRegion={tone === "danger" ? "assertive" : "polite"}
      >
        <Icon name={icon} color={c.fg} />
        <Text style={[styles.noticeText, { color: c.fg }]}>{children}</Text>
      </View>
    </Enter>
  );
}

export function Button({
  label,
  hint,
  icon,
  variant = "outline",
  onPress,
  disabled = false,
  busy = false,
  style,
}: {
  label: string;
  /** Second line under the label. */
  hint?: string;
  icon?: IconName;
  variant?: "primary" | "outline";
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const primary = variant === "primary";
  const fg = primary ? colors.onAccent : colors.fg;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || busy}
      accessibilityRole="button"
      accessibilityLabel={hint ? `${label}. ${hint}` : label}
      accessibilityState={{ disabled: disabled || busy, busy }}
      style={({ pressed }) => [
        styles.button,
        primary
          ? { backgroundColor: pressed ? colors.accenth : colors.accent, borderColor: colors.accent }
          : { backgroundColor: pressed ? colors.raised : colors.card, borderColor: colors.control },
        pressed && { transform: [{ scale: 0.98 }] },
        (disabled || busy) && { opacity: 0.6 },
        style,
      ]}
    >
      {busy ? <ActivityIndicator color={fg} /> : icon && <Icon name={icon} color={fg} />}
      <View style={styles.buttonBody}>
        <Text style={[styles.buttonText, { color: fg }]}>{label}</Text>
        {hint && <Text style={[styles.buttonHint, { color: primary ? fg : colors.mutedfg }]}>{hint}</Text>}
      </View>
    </Pressable>
  );
}

const peak = (x: number) => `H${x - 6}C${x - 2} 26 ${x - 2} 6 ${x} 6S${x + 2} 26 ${x + 6} 26`;
const GLYPHS: Record<string, string> = {
  double_bite: `M2 26${peak(24)}${peak(40)}H62`,
  triple_bite: `M2 26${peak(16)}${peak(32)}${peak(48)}H62`,
  long_clench: "M2 26H12C16 26 15 8 20 8H44C49 8 48 26 52 26H62",
  bite_pause_bite: `M2 26${peak(14)}${peak(50)}H62`,
};

/** The shape of a cue pattern as bite force over time. Same drawing as the dashboard. */
export function PatternGlyph({ id }: { id: string }) {
  return (
    <View style={styles.glyph} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
      <Svg width={72} height={36} viewBox="0 0 64 32">
        <Path d={GLYPHS[id] ?? "M2 26H62"} fill="none" stroke={colors.accent} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    </View>
  );
}

/** Echo Bridge, the PEEP AI mark, without its tile: it is only used on the brand teal. */
export function Logo({ size }: { size: number }) {
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
      <Svg width={(size * 38) / 42} height={size} viewBox="12 12 38 42">
        <Path d="M22 18C33.046 18 42 26.954 42 38" fill="none" stroke={colors.onAccent} strokeWidth={6} strokeLinecap="round" />
        <Path d="M22 30C26.418 30 30 33.582 30 38" fill="none" stroke={colors.care} strokeWidth={6} strokeLinecap="round" />
        <Circle cx={22} cy={46} r={4.5} fill={colors.warm} />
      </Svg>
    </View>
  );
}

/** Row that wraps its children when text is large or the screen is narrow. */
export function Wrap({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.wrap, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  glyph: { backgroundColor: colors.accentsoft, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 8 },
  chip: { flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4, alignSelf: "flex-start" },
  chipText: { fontSize: 15, lineHeight: 21, fontWeight: "600", flexShrink: 1, fontFamily: fonts.bold },
  notice: { flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderRadius: 12, padding: 14 },
  noticeText: { flex: 1, fontSize: 18, lineHeight: 26, fontWeight: "600", fontFamily: fonts.bold },
  button: { minHeight: 64, borderRadius: 12, borderWidth: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 10 },
  buttonBody: { flexShrink: 1, alignItems: "center" },
  buttonText: { fontSize: 18, lineHeight: 24, fontWeight: "700", textAlign: "center", fontFamily: fonts.bold },
  buttonHint: { fontSize: 15, lineHeight: 21, textAlign: "center", fontFamily: fonts.text },
  wrap: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
});
