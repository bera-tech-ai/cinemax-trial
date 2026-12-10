import { useEffect, useRef, useState } from "react";
import { Animated, Easing, Pressable, View } from "react-native";
import { LogoMark, Wordmark } from "@/components/cinemax";

/**
 * Opening ident (~1.9s, tap to skip): the Film Strip C curls in with a
 * rotation + scale settle, the play ignites (opacity/scale pulse via the
 * mark), then the Wordmark Crescent fades up. Native animation only —
 * no bundled video, so the APK diet holds. Home loads underneath.
 */
export function IntroAnimation() {
  const [visible, setVisible] = useState(true);
  const curl = useRef(new Animated.Value(0)).current;
  const word = useRef(new Animated.Value(0)).current;
  const fade = useRef(new Animated.Value(1)).current;
  const done = useRef(false);

  const finish = () => {
    if (done.current) return;
    done.current = true;
    Animated.timing(fade, { toValue: 0, duration: 260, useNativeDriver: true }).start(() => setVisible(false));
  };

  useEffect(() => {
    Animated.sequence([
      Animated.timing(curl, { toValue: 1, duration: 900, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(word, { toValue: 1, duration: 550, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.delay(420),
    ]).start(() => finish());
    const guard = setTimeout(finish, 2400);
    return () => clearTimeout(guard);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!visible) return null;
  const rotate = curl.interpolate({ inputRange: [0, 1], outputRange: ["-140deg", "0deg"] });
  const scale = curl.interpolate({ inputRange: [0, 0.7, 1], outputRange: [0.3, 1.08, 1] });
  const wordY = word.interpolate({ inputRange: [0, 1], outputRange: [16, 0] });
  return (
    <Animated.View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, zIndex: 999, backgroundColor: "#050505", alignItems: "center", justifyContent: "center", opacity: fade }}>
      <Pressable onPress={finish} style={{ flex: 1, width: "100%", alignItems: "center", justifyContent: "center" }} accessibilityLabel="Skip intro">
        <Animated.View style={{ opacity: curl, transform: [{ rotate }, { scale }] }}>
          <LogoMark size={168} />
        </Animated.View>
        <Animated.View style={{ opacity: word, transform: [{ translateY: wordY }], marginTop: 26 }}>
          <Wordmark size={40} />
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}
