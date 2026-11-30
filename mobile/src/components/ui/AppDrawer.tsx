import { MaterialCommunityIcons } from '@expo/vector-icons';
import { usePathname, useRouter } from 'expo-router';
import React, { createContext, useCallback, useContext, useState } from 'react';
import {
  Alert,
  Animated,
  Dimensions,
  Easing,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../context/AuthContext';
import { useOffline } from '../../context/OfflineContext';
import { useAppTheme, useThemedStyles } from '../../context/ThemeContext';
import { CardShadow, Radii, Spacing, ThemeMode, ThemePalette } from '../../theme/tokens';
import { BrandLogo } from './Common';

interface DrawerContextValue {
  isOpen: boolean;
  openDrawer: () => void;
  closeDrawer: () => void;
}

const DrawerContext = createContext<DrawerContextValue | undefined>(undefined);

const DRAWER_WIDTH = Math.min(316, Math.round(Dimensions.get('window').width * 0.82));

interface DrawerNavItem {
  label: string;
  route: string;
  matchPaths: string[];
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  accent?: string;
}

const MAIN_ITEMS: DrawerNavItem[] = [
  { label: 'Home Hub', route: '/(tabs)', matchPaths: ['/', '/(tabs)'], icon: 'view-dashboard-outline' },
  { label: 'Products', route: '/(tabs)/products', matchPaths: ['/products'], icon: 'devices' },
  { label: 'Smart Scanner', route: '/(tabs)/scan', matchPaths: ['/scan'], icon: 'line-scan' },
  { label: 'Document Vault', route: '/(tabs)/vault', matchPaths: ['/vault'], icon: 'folder-lock-outline' },
  { label: 'Profile & Settings', route: '/(tabs)/profile', matchPaths: ['/profile'], icon: 'account-circle-outline' },
];

const TOOL_ITEMS: DrawerNavItem[] = [
  { label: 'Add New Product', route: '/products/form', matchPaths: ['/products/form'], icon: 'plus-circle-outline' },
  { label: 'Log Repair', route: '/repairs/form', matchPaths: ['/repairs/form'], icon: 'wrench-outline' },
  { label: 'Expiry Calendar', route: '/calendar', matchPaths: ['/calendar'], icon: 'calendar-month-outline' },
  { label: 'AMC Contracts', route: '/amc', matchPaths: ['/amc'], icon: 'file-certificate-outline' },
  { label: 'Maintenance Care', route: '/maintenance', matchPaths: ['/maintenance'], icon: 'tools' },
  { label: 'Claim Assistant', route: '/claims', matchPaths: ['/claims'], icon: 'clipboard-check-outline' },
  { label: 'Family Vault', route: '/family', matchPaths: ['/family'], icon: 'account-group-outline' },
  { label: 'Offline Sync Queue', route: '/offline', matchPaths: ['/offline'], icon: 'cloud-sync-outline' },
  { label: 'Reminders & Alerts', route: '/notifications', matchPaths: ['/notifications'], icon: 'bell-outline' },
];

export function DrawerProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const { user, signOut } = useAuth();
  const { isOnline, pendingCount } = useOffline();
  const { colors, themePreference, setThemePreference } = useAppTheme();
  const styles = useThemedStyles(createStyles);

  const [visible, setVisible] = useState(false);
  const [slideX] = useState(() => new Animated.Value(-DRAWER_WIDTH));
  const [backdropOpacity] = useState(() => new Animated.Value(0));

  const openDrawer = useCallback(() => {
    slideX.setValue(-DRAWER_WIDTH);
    backdropOpacity.setValue(0);
    setVisible(true);
    Animated.parallel([
      Animated.timing(slideX, {
        toValue: 0,
        duration: 240,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(backdropOpacity, {
        toValue: 1,
        duration: 240,
        useNativeDriver: true,
      }),
    ]).start();
  }, [backdropOpacity, slideX]);

  const closeDrawerWithCallback = useCallback(
    (afterClose?: () => void) => {
      Animated.parallel([
        Animated.timing(slideX, {
          toValue: -DRAWER_WIDTH,
          duration: 200,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(backdropOpacity, {
          toValue: 0,
          duration: 200,
          useNativeDriver: true,
        }),
      ]).start(() => {
        setVisible(false);
        afterClose?.();
      });
    },
    [backdropOpacity, slideX]
  );

  const closeDrawer = useCallback(() => {
    closeDrawerWithCallback();
  }, [closeDrawerWithCallback]);

  const navigateTo = (route: string) => {
    closeDrawerWithCallback(() => {
      router.push(route as never);
    });
  };

  const handleLogout = () => {
    closeDrawerWithCallback(() => {
      Alert.alert('Log Out', 'Are you sure you want to log out of WarrantyWise?', [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Log Out',
          style: 'destructive',
          onPress: async () => {
            await signOut();
            router.replace('/(auth)/login');
          },
        },
      ]);
    });
  };

  const initials = (user?.name || 'W')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);

  return (
    <DrawerContext.Provider value={{ isOpen: visible, openDrawer, closeDrawer }}>
      {children}

      <Modal
        visible={visible}
        transparent
        animationType="none"
        statusBarTranslucent
        onRequestClose={closeDrawer}
      >
        <View style={styles.overlayRoot}>
          <Animated.View style={[styles.backdrop, { opacity: backdropOpacity }]}>
            <Pressable style={StyleSheet.absoluteFill} onPress={closeDrawer} />
          </Animated.View>

          <Animated.View
            style={[
              styles.drawerPanel,
              {
                width: DRAWER_WIDTH,
                paddingBottom: Math.max(insets.bottom, Spacing.md),
                transform: [{ translateX: slideX }],
              },
            ]}
          >
            {/* Navy Executive Drawer Header */}
            <View style={[styles.drawerHeader, { paddingTop: Math.max(insets.top, Spacing.lg) + 8 }]}>
              <View style={styles.headerGlow} />
              <View style={styles.brandBar}>
                <View style={styles.brandLeft}>
                  <BrandLogo size={32} framed />
                  <Text style={styles.brandName}>WarrantyWise</Text>
                </View>
                <Pressable
                  onPress={closeDrawer}
                  style={({ pressed }) => [styles.closeBtn, pressed && styles.pressed]}
                  accessibilityLabel="Close menu"
                >
                  <MaterialCommunityIcons name="close" size={20} color="#FFFFFF" />
                </Pressable>
              </View>

              <View style={styles.userCard}>
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>{initials}</Text>
                </View>
                <View style={styles.userInfo}>
                  <Text style={styles.userName} numberOfLines={1}>
                    {user?.name || 'WarrantyWise User'}
                  </Text>
                  <Text style={styles.userEmail} numberOfLines={1}>
                    {user?.email || 'Protected Vault'}
                  </Text>
                </View>
                <View
                  style={[
                    styles.statusDot,
                    { backgroundColor: isOnline ? '#34D399' : '#FBBF24' },
                  ]}
                />
              </View>
            </View>

            {/* Navigation Items */}
            <ScrollView
              style={styles.scroll}
              contentContainerStyle={styles.scrollContent}
              showsVerticalScrollIndicator={false}
            >
              <Text style={styles.groupHeading}>NAVIGATION</Text>
              {MAIN_ITEMS.map((item) => {
                const active = item.matchPaths.includes(pathname);
                return (
                  <Pressable
                    key={item.route}
                    onPress={() => navigateTo(item.route)}
                    style={({ pressed }) => [
                      styles.navRow,
                      active && styles.navRowActive,
                      pressed && styles.pressed,
                    ]}
                  >
                    <MaterialCommunityIcons
                      name={item.icon}
                      size={20}
                      color={active ? colors.primary : colors.textSecondary}
                    />
                    <Text style={[styles.navLabel, active && styles.navLabelActive]}>
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}

              <View style={styles.divider} />
              <Text style={styles.groupHeading}>LIFECYCLE &amp; TOOLS</Text>

              {TOOL_ITEMS.map((item) => {
                const active = item.matchPaths.includes(pathname);
                const showBadge = item.route === '/offline' && pendingCount > 0;
                return (
                  <Pressable
                    key={item.route}
                    onPress={() => navigateTo(item.route)}
                    style={({ pressed }) => [
                      styles.navRow,
                      active && styles.navRowActive,
                      pressed && styles.pressed,
                    ]}
                  >
                    <MaterialCommunityIcons
                      name={item.icon}
                      size={20}
                      color={active ? colors.primary : colors.textSecondary}
                    />
                    <Text style={[styles.navLabel, active && styles.navLabelActive]}>
                      {item.label}
                    </Text>
                    {showBadge ? (
                      <View style={styles.badge}>
                        <Text style={styles.badgeText}>{pendingCount}</Text>
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
            </ScrollView>

            {/* Sticky Theme Toggle & Logout Footer */}
            <View style={styles.footer}>
              <View style={styles.themeBar}>
                {(
                  [
                    ['light', 'white-balance-sunny', 'Light'],
                    ['dark', 'moon-waning-crescent', 'Dark'],
                    ['system', 'cellphone-cog', 'Auto'],
                  ] as const
                ).map(([mode, icon, label]) => {
                  const selected = themePreference === mode;
                  return (
                    <Pressable
                      key={mode}
                      onPress={() => void setThemePreference(mode as ThemeMode)}
                      style={[styles.themeChip, selected && styles.themeChipActive]}
                    >
                      <MaterialCommunityIcons
                        name={icon}
                        size={14}
                        color={selected ? '#FFFFFF' : colors.textSecondary}
                      />
                      <Text style={[styles.themeChipText, selected && styles.themeChipTextActive]}>
                        {label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Pressable
                onPress={handleLogout}
                style={({ pressed }) => [styles.logoutRow, pressed && styles.pressed]}
              >
                <MaterialCommunityIcons name="logout" size={19} color={colors.danger} />
                <Text style={styles.logoutText}>Log Out</Text>
              </Pressable>
            </View>
          </Animated.View>
        </View>
      </Modal>
    </DrawerContext.Provider>
  );
}

export function useDrawer(): DrawerContextValue {
  const ctx = useContext(DrawerContext);
  if (!ctx) {
    throw new Error('useDrawer must be used inside DrawerProvider');
  }
  return ctx;
}

const createStyles = (Palette: ThemePalette) =>
  StyleSheet.create({
    overlayRoot: {
      flex: 1,
      flexDirection: 'row',
    },
    backdrop: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      backgroundColor: 'rgba(9, 17, 34, 0.56)',
    },
    drawerPanel: {
      height: '100%',
      backgroundColor: Palette.surface,
      borderRightWidth: 1,
      borderRightColor: Palette.border,
      ...CardShadow,
    },
    drawerHeader: {
      backgroundColor: Palette.heroBg,
      borderBottomWidth: 1,
      borderBottomColor: Palette.heroBorder,
      paddingHorizontal: Spacing.lg,
      paddingBottom: Spacing.lg,
      overflow: 'hidden',
    },
    headerGlow: {
      position: 'absolute',
      width: 140,
      height: 140,
      borderRadius: 70,
      backgroundColor: 'rgba(59, 130, 246, 0.18)',
      top: -40,
      right: -30,
    },
    brandBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: Spacing.lg,
    },
    brandLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.sm,
    },
    brandName: {
      fontSize: 17,
      fontWeight: '800',
      color: '#FFFFFF',
      letterSpacing: -0.3,
    },
    closeBtn: {
      width: 34,
      height: 34,
      borderRadius: Radii.pill,
      backgroundColor: 'rgba(255, 255, 255, 0.14)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    userCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.md,
      backgroundColor: 'rgba(255, 255, 255, 0.1)',
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.14)',
      borderRadius: Radii.md,
      padding: Spacing.sm + 2,
    },
    avatar: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: 'rgba(255, 255, 255, 0.18)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    avatarText: {
      color: '#FFFFFF',
      fontSize: 14,
      fontWeight: '800',
    },
    userInfo: { flex: 1 },
    userName: { fontSize: 14, fontWeight: '800', color: '#FFFFFF' },
    userEmail: { fontSize: 11, color: '#DBEAFE' },
    statusDot: { width: 8, height: 8, borderRadius: 4 },
    scroll: { flex: 1 },
    scrollContent: {
      padding: Spacing.md,
      paddingBottom: Spacing.xl,
    },
    groupHeading: {
      fontSize: 10,
      fontWeight: '800',
      letterSpacing: 1,
      color: Palette.textMuted,
      paddingHorizontal: Spacing.sm,
      marginTop: Spacing.xs,
      marginBottom: Spacing.xs,
    },
    navRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.md,
      paddingHorizontal: Spacing.md,
      paddingVertical: 11,
      borderRadius: Radii.md,
      marginBottom: 2,
    },
    navRowActive: {
      backgroundColor: Palette.primaryLight,
    },
    navLabel: {
      flex: 1,
      fontSize: 14,
      fontWeight: '600',
      color: Palette.textPrimary,
    },
    navLabelActive: {
      color: Palette.primary,
      fontWeight: '800',
    },
    divider: {
      height: 1,
      backgroundColor: Palette.border,
      marginVertical: Spacing.sm,
    },
    badge: {
      backgroundColor: Palette.warningBg,
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: Radii.pill,
    },
    badgeText: {
      fontSize: 11,
      fontWeight: '800',
      color: Palette.warning,
    },
    footer: {
      borderTopWidth: 1,
      borderTopColor: Palette.border,
      paddingHorizontal: Spacing.md,
      paddingTop: Spacing.sm + 2,
      gap: Spacing.sm,
      backgroundColor: Palette.surface,
    },
    themeBar: {
      flexDirection: 'row',
      gap: 6,
    },
    themeChip: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
      paddingVertical: 7,
      borderRadius: Radii.sm,
      borderWidth: 1,
      borderColor: Palette.border,
      backgroundColor: Palette.surfaceMuted,
    },
    themeChipActive: {
      backgroundColor: Palette.buttonBg,
      borderColor: Palette.buttonBg,
    },
    themeChipText: {
      fontSize: 11,
      fontWeight: '700',
      color: Palette.textSecondary,
    },
    themeChipTextActive: {
      color: '#FFFFFF',
    },
    logoutRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.sm,
      paddingVertical: 8,
      paddingHorizontal: Spacing.sm,
      borderRadius: Radii.md,
    },
    logoutText: {
      fontSize: 14,
      fontWeight: '700',
      color: Palette.danger,
    },
    pressed: { opacity: 0.78 },
  });
