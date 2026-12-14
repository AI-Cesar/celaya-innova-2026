import React, { useRef } from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS, RADIUS, SPACING } from '../theme/colors';

const LOGO_CELAYA = require('../../assets/logo-celaya.png');
const REQUIRED_TAPS = 5;
const TAP_WINDOW_MS = 2000;
const LONG_PRESS_MS = 3000;

export default function AppHeader({ onLogoPress }) {
  const insets = useSafeAreaInsets();
  const tapTimestampsRef = useRef([]);

  const handleLogoTap = () => {
    if (!onLogoPress) return;
    const now = Date.now();
    const recent = tapTimestampsRef.current.filter((t) => now - t <= TAP_WINDOW_MS);
    recent.push(now);
    if (recent.length >= REQUIRED_TAPS) {
      tapTimestampsRef.current = [];
      onLogoPress();
    } else {
      tapTimestampsRef.current = recent;
    }
  };

  const handleLogoLongPress = () => {
    if (!onLogoPress) return;
    tapTimestampsRef.current = [];
    onLogoPress();
  };

  return (
    <View style={[styles.wrapper, { paddingTop: Math.max(insets.top, 10) + 6 }]}>
      <View style={styles.content}>
        <TouchableOpacity
          style={styles.logoPill}
          onPress={handleLogoTap}
          onLongPress={handleLogoLongPress}
          delayLongPress={LONG_PRESS_MS}
          activeOpacity={1}
          disabled={!onLogoPress}
          accessibilityLabel="Logo Gobierno Municipal de Celaya 2024-2027"
        >
          <Image
            source={LOGO_CELAYA}
            style={styles.logo}
            resizeMode="contain"
          />
        </TouchableOpacity>

        <View style={styles.titleGroup}>
          <Text style={styles.title} numberOfLines={1} adjustsFontSizeToFit>
            Celaya Innova • Reporte Ciudadano
          </Text>
          <Text style={styles.subtitle} numberOfLines={1}>
            Gobierno Municipal 2024–2027
          </Text>
        </View>
      </View>

      <View style={styles.goldAccentBar} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    backgroundColor: COLORS.primaryDark,
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.md,
    gap: SPACING.md,
  },
  logoPill: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.sm + 2,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: COLORS.goldLight,
    justifyContent: 'center',
    alignItems: 'center',
  },
  logo: {
    width: 96,
    height: 25,
  },
  titleGroup: {
    flex: 1,
    justifyContent: 'center',
  },
  title: {
    color: COLORS.textOnPrimary,
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  subtitle: {
    color: COLORS.goldLight,
    fontSize: 11.5,
    fontWeight: '500',
    marginTop: 2,
    letterSpacing: 0.1,
  },
  goldAccentBar: {
    height: 2.5,
    backgroundColor: COLORS.gold,
  },
});
