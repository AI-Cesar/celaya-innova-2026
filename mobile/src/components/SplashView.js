import React, { useEffect, useRef } from 'react';
import {
  ActivityIndicator,
  Animated,
  Image,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { COLORS, RADIUS, SHADOWS, SPACING } from '../theme/colors';

const LOGO_CELAYA = require('../../assets/logo-celaya.png');

export default function SplashView({ visible }) {
  const opacity = useRef(new Animated.Value(1)).current;
  const scale = useRef(new Animated.Value(0.96)).current;

  useEffect(() => {
    Animated.timing(scale, {
      toValue: 1,
      duration: 420,
      useNativeDriver: true,
    }).start();
  }, [scale]);

  useEffect(() => {
    if (!visible) {
      Animated.timing(opacity, {
        toValue: 0,
        duration: 280,
        useNativeDriver: true,
      }).start();
    }
  }, [visible, opacity]);

  return (
    <Animated.View
      pointerEvents={visible ? 'auto' : 'none'}
      style={[styles.overlay, { opacity }]}
    >
      <View style={styles.topBand} />
      <View style={styles.topGoldLine} />

      <Animated.View style={[styles.centerBlock, { transform: [{ scale }] }]}>
        <View style={styles.logoCard}>
          <Image
            source={LOGO_CELAYA}
            style={styles.logo}
            resizeMode="contain"
            accessibilityLabel="Logo oficial Gobierno Municipal de Celaya 2024-2027"
          />
        </View>

        <View style={styles.divider} />

        <Text style={styles.appTitle}>Celaya Innova</Text>
        <Text style={styles.appSubtitle}>Reporte Ciudadano</Text>

        <View style={styles.loaderWrap}>
          <ActivityIndicator size="small" color={COLORS.primary} />
          <Text style={styles.loaderText}>Cargando servicios municipales...</Text>
        </View>
      </Animated.View>

      <View style={styles.footer}>
        <Text style={styles.footerMain}>GOBIERNO MUNICIPAL DE CELAYA 2024–2027</Text>
        <Text style={styles.footerSub}>Celaya es la esperanza</Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: COLORS.background,
    zIndex: 999,
    justifyContent: 'space-between',
  },
  topBand: {
    height: 10,
    backgroundColor: COLORS.primaryDark,
  },
  topGoldLine: {
    height: 3,
    backgroundColor: COLORS.gold,
  },
  centerBlock: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: SPACING.xxl,
  },
  logoCard: {
    backgroundColor: COLORS.surface,
    paddingHorizontal: 26,
    paddingVertical: 20,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...SHADOWS.card,
  },
  logo: {
    width: 224,
    height: 58,
  },
  divider: {
    width: 56,
    height: 2.5,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.gold,
    marginTop: SPACING.xl,
    marginBottom: SPACING.lg,
  },
  appTitle: {
    fontSize: 24,
    fontWeight: '800',
    color: COLORS.primaryDark,
    letterSpacing: -0.4,
  },
  appSubtitle: {
    fontSize: 14.5,
    fontWeight: '500',
    color: COLORS.textSecondary,
    marginTop: 4,
  },
  loaderWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    marginTop: 28,
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  loaderText: {
    fontSize: 12.5,
    color: COLORS.textSecondary,
    fontWeight: '500',
  },
  footer: {
    alignItems: 'center',
    paddingBottom: 34,
    paddingHorizontal: SPACING.lg,
  },
  footerMain: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primaryDark,
    letterSpacing: 0.9,
  },
  footerSub: {
    fontSize: 12,
    color: COLORS.gold,
    fontWeight: '600',
    marginTop: 3,
  },
});
