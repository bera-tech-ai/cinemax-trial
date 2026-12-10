import { useEffect, useState } from "react";
import { StyleSheet, Text as RNText, type TextProps, type TextStyle } from "react-native";

import { getPrefs, peekPrefs, subscribePrefs } from "@/lib/prefs";

/** App-wide text. When the Larger text setting is on, every label in the app
 *  scales up (headings a little less, so layouts do not break). This is the
 *  single Text used by all screens and components. */
export function ScaledText({ style, ...props }: TextProps) {
  const [larger, setLarger] = useState(peekPrefs().largerText);
  useEffect(() => {
    let active = true;
    void getPrefs().then((prefs) => { if (active) setLarger(prefs.largerText); });
    const off = subscribePrefs((prefs) => setLarger(prefs.largerText));
    return () => { active = false; off(); };
  }, []);

  if (!larger) return <RNText style={style} {...props} />;
  const flat = (StyleSheet.flatten(style) ?? {}) as TextStyle;
  const fontSize = typeof flat.fontSize === "number" ? flat.fontSize : 14;
  const factor = fontSize >= 26 ? 1.08 : fontSize >= 18 ? 1.12 : 1.18;
  const scaled: TextStyle = { fontSize: Math.round(fontSize * factor * 10) / 10 };
  if (typeof flat.lineHeight === "number") scaled.lineHeight = Math.round(flat.lineHeight * factor * 10) / 10;
  return <RNText style={[style, scaled]} {...props} />;
}
