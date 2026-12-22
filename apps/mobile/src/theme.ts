import { StyleSheet } from "react-native";

// PEEP AI design tokens, same values as apps/dashboard/src/index.css. Keep in
// sync. Teal is the brand; red, amber, green and blue only mean a system state.
export const colors = {
  onDeepMuted: "#D3E3E6",
  bg: "#F8F7F4",
  card: "#FFFFFF",
  raised: "#EFF2F2",
  border: "#DCE3E6",
  control: "#708399",
  fg: "#102A43",
  mutedfg: "#486581",
  onAccent: "#FFFFFF",
  accent: "#0F4C5C",
  accenth: "#0B3A46",
  accentsoft: "#E4F2F1",
  care: "#2EC4B6", // on dark teal only, too light for white
  warm: "#F4A261", // the signal node in the logo
  ok: "#15803D",
  oksoft: "#DCFCE7",
  danger: "#C62828",
  dangerh: "#A31F1F",
  dangersoft: "#FDECEC",
  warn: "#B45309",
  warnsoft: "#FEF3C7",
  info: "#0369A1",
  infosoft: "#E0F2FE",
  // Aqua gradient (over-water) + glass. Expo has no blur, so glass is a more
  // opaque white that still reads over the gradient.
  grad1: "#CFEFE6",
  grad2: "#9AD4D6",
  grad3: "#86B9E0",
  glass: "rgba(255,255,255,0.82)",
  glassBorder: "rgba(255,255,255,0.72)",
};

// Be Vietnam Pro for text, Inter for numbers (loaded in App.tsx via expo-font).
export const fonts = {
  text: "BeVietnamPro",
  bold: "BeVietnamPro-Bold",
  num: "Inter",
};

export const shared = StyleSheet.create({
  /** Page column: full width on phones, centred on tablets and web. */
  page: { flexGrow: 1, width: "100%", maxWidth: 560, alignSelf: "center", paddingHorizontal: 16, paddingTop: 16, paddingBottom: 32 },
  card: { backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.glassBorder, borderRadius: 16, padding: 16, shadowColor: "#0F4C5C", shadowOpacity: 0.12, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 2 },
  h1: { color: colors.fg, fontSize: 28, lineHeight: 36, fontWeight: "700", fontFamily: fonts.bold },
  h2: { color: colors.fg, fontSize: 22, lineHeight: 30, fontWeight: "700", fontFamily: fonts.bold },
  body: { color: colors.fg, fontSize: 20, lineHeight: 30, fontFamily: fonts.text },
  muted: { color: colors.mutedfg, fontSize: 17, lineHeight: 25, fontFamily: fonts.text },
  // On the bare gradient, #102A43 (not the faint grey); grey stays on cards.
  footer: { color: colors.fg, fontSize: 16, lineHeight: 24, marginTop: 28, textAlign: "center", fontFamily: fonts.text },
});
