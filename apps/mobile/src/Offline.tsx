import { useEffect, useState } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import type { Contact } from "./api";
import type { Strings } from "./i18n";
import type { Pending } from "./outbox";
import { colors, fonts } from "./theme";
import { Button, Enter } from "./ui";
import { chimeDanger, isSpeaking, micInUse, say, stopSaying } from "./voice";

const callable = (phone: string) => /^[+\d][\d\s-]{5,}$/.test(phone); // masked 090xxxxxxx fails

/** The call could not be sent. Until it is, this phone is the alarm: it rings and shouts for the people nearby. */
export function UnsentCall({ call, contact, now, t, onRetry, onCancel }: { call: Pending; contact?: Contact; now: number; t: Strings; onRetry: () => void; onCancel: () => void }) {
  const [quiet, setQuiet] = useState(false);
  useEffect(() => {
    if (quiet) return;
    let n = 0;
    const shout = () => {
      if (micInUse() || isSpeaking()) return;
      if (n++ % 2 === 0) chimeDanger();
      else void say(t.off_shout, t.speechLang);
    };
    shout();
    const id = setInterval(shout, 4500);
    return () => {
      clearInterval(id);
      stopSaying();
    };
  }, [quiet, t]);
  const waited = Math.max(0, Math.floor((now - call.at) / 1000));
  return (
    <Enter style={styles.box}>
      <Text style={styles.title} accessibilityRole="header" accessibilityLiveRegion="assertive">{t.off_title}</Text>
      <Text style={styles.sub}>{t.off_sub}</Text>
      <Text style={styles.time}>{t.off_waited.replace("{t}", `${Math.floor(waited / 60)}:${String(waited % 60).padStart(2, "0")}`)}</Text>
      <Text style={styles.sub}>{t.off_phone}</Text>
      {contact && callable(contact.phone) && <Button variant="primary" icon="phone" label={t.off_callName.replace("{name}", contact.name)} hint={contact.phone} onPress={() => void Linking.openURL(`tel:${contact.phone.replace(/[^\d+]/g, "")}`)} style={styles.wide} />}
      <Button variant={contact && callable(contact.phone) ? undefined : "primary"} icon="phone" label={t.call115} hint={t.dials115} onPress={() => void Linking.openURL("tel:115")} style={styles.wide} />
      <Button label={t.off_retry} onPress={onRetry} style={styles.wide} />
      <View style={styles.pair}>
        <Button label={quiet ? t.off_loud : t.off_quiet} onPress={() => setQuiet((v) => !v)} style={styles.half} />
        <Button label={t.off_cancel} onPress={onCancel} style={styles.half} />
      </View>
    </Enter>
  );
}

const styles = StyleSheet.create({
  box: { marginTop: 14, padding: 18, borderRadius: 14, borderWidth: 3, borderColor: colors.danger, backgroundColor: colors.dangersoft },
  title: { color: colors.danger, fontSize: 28, lineHeight: 36, fontWeight: "800", textAlign: "center", fontFamily: fonts.bold },
  sub: { color: colors.fg, fontSize: 19, lineHeight: 27, textAlign: "center", marginTop: 6, fontFamily: fonts.text },
  time: { color: colors.fg, fontSize: 19, lineHeight: 27, textAlign: "center", marginTop: 6, fontWeight: "700", fontFamily: fonts.bold, fontVariant: ["tabular-nums"] },
  wide: { width: "100%", minHeight: 64, marginTop: 12 },
  pair: { flexDirection: "row", gap: 10, marginTop: 12 },
  half: { flex: 1, minHeight: 56 },
});
