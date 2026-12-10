import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS, RADIUS, SPACING } from '../theme/colors';

const TABS = [
  {
    key: 'reportar',
    label: 'Reportar',
    iconActive: 'megaphone',
    iconInactive: 'megaphone-outline',
  },
  {
    key: 'mis-reportes',
    label: 'Mis Reportes',
    iconActive: 'document-text',
    iconInactive: 'document-text-outline',
  },
];

export default function BottomTabBar({ activeTab, onSelectTab, reportesCount = 0 }) {
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.container, { paddingBottom: Math.max(insets.bottom, 8) }]}>
      {TABS.map((tab) => {
        const isActive = activeTab === tab.key;
        const showBadge = tab.key === 'mis-reportes' && reportesCount > 0;

        return (
          <TouchableOpacity
            key={tab.key}
            style={styles.tabButton}
            onPress={() => onSelectTab(tab.key)}
            activeOpacity={0.78}
            accessibilityRole="tab"
            accessibilityState={{ selected: isActive }}
          >
            {isActive && <View style={styles.activeTopIndicator} />}

            <View style={[styles.tabPill, isActive && styles.tabPillActive]}>
              <View style={[styles.iconRow, showBadge && styles.iconRowWithBadge]}>
                <Ionicons
                  name={isActive ? tab.iconActive : tab.iconInactive}
                  size={21}
                  color={isActive ? COLORS.primaryDark : COLORS.textSecondary}
                />
                {showBadge && (
                  <View style={[styles.badge, isActive && styles.badgeActive]}>
                    <Text style={styles.badgeText}>
                      {reportesCount > 99 ? '99+' : reportesCount}
                    </Text>
                  </View>
                )}
              </View>
              <Text style={[styles.label, isActive && styles.labelActive]} numberOfLines={1}>
                {tab.label}
              </Text>
            </View>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: 6,
    paddingHorizontal: SPACING.md,
  },
  tabButton: {
    flex: 1,
    alignItems: 'center',
    position: 'relative',
  },
  activeTopIndicator: {
    position: 'absolute',
    top: -6,
    width: 44,
    height: 3,
    borderBottomLeftRadius: 3,
    borderBottomRightRadius: 3,
    backgroundColor: COLORS.primary,
  },
  tabPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: RADIUS.pill,
  },
  tabPillActive: {
    backgroundColor: COLORS.primarySoft,
  },
  iconRow: {
    position: 'relative',
  },
  iconRowWithBadge: {
    marginRight: 10,
  },
  label: {
    fontSize: 13.5,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  labelActive: {
    color: COLORS.primaryDark,
    fontWeight: '700',
  },
  badge: {
    position: 'absolute',
    top: -6,
    right: -8,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 5,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeActive: {
    backgroundColor: COLORS.primary,
  },
  badgeText: {
    color: COLORS.textOnPrimary,
    fontSize: 10,
    fontWeight: '800',
  },
});
