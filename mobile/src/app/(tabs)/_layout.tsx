import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Redirect, Tabs } from 'expo-router';
import React from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BrandLogo } from '../../components/ui/Common';
import { useAuth } from '../../context/AuthContext';
import { useAppTheme, useThemedStyles } from '../../context/ThemeContext';
import { CardShadow, Radii, Spacing, ThemePalette } from '../../theme/tokens';

export default function TabsLayout() {
  const { user, isLoading } = useAuth();
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const bottomInset = Math.max(insets.bottom, Platform.OS === 'ios' ? 20 : 10);

  if (!isLoading && !user) {
    return <Redirect href="/(auth)/login" />;
  }

  return (
    <Tabs
      screenOptions={{
        headerStyle: {
          backgroundColor: colors.surface,
          elevation: 0,
          shadowOpacity: 0,
          borderBottomWidth: 1,
          borderBottomColor: colors.border,
        },
        headerTitleStyle: {
          color: colors.primary,
          fontWeight: '800',
          fontSize: 18,
          letterSpacing: -0.3,
        },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          borderTopWidth: 1,
          height: 64 + bottomInset,
          paddingBottom: bottomInset + 4,
          paddingTop: 6,
          ...CardShadow,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '700',
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          headerTitle: () => (
            <View style={styles.brandTitleRow}>
              <BrandLogo size={28} framed />
              <Text style={styles.brandTitleText}>WarrantyWise</Text>
            </View>
          ),
          tabBarIcon: ({ color, focused }) => (
            <MaterialCommunityIcons
              name={focused ? 'view-dashboard' : 'view-dashboard-outline'}
              size={22}
              color={color as string}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="products"
        options={{
          title: 'Products',
          tabBarIcon: ({ color }) => (
            <MaterialCommunityIcons name="devices" size={22} color={color as string} />
          ),
        }}
      />
      <Tabs.Screen
        name="scan"
        options={{
          title: 'Scan',
          headerTitle: 'Smart Scanner',
          tabBarIcon: ({ focused }) => (
            <View style={[styles.scanFab, focused && styles.scanFabActive]}>
              <MaterialCommunityIcons name="line-scan" size={22} color="#FFFFFF" />
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="vault"
        options={{
          title: 'Vault',
          headerTitle: 'Document Vault',
          tabBarIcon: ({ color, focused }) => (
            <MaterialCommunityIcons
              name={focused ? 'folder-lock' : 'folder-lock-outline'}
              size={22}
              color={color as string}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarIcon: ({ color, focused }) => (
            <MaterialCommunityIcons
              name={focused ? 'account-circle' : 'account-circle-outline'}
              size={22}
              color={color as string}
            />
          ),
        }}
      />
    </Tabs>
  );
}

const createStyles = (Palette: ThemePalette) => StyleSheet.create({
  brandTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  brandTitleText: {
    fontSize: 18,
    fontWeight: '800',
    color: Palette.primary,
    letterSpacing: -0.4,
  },
  scanFab: {
    width: 44,
    height: 36,
    borderRadius: Radii.pill,
    backgroundColor: Palette.buttonBg,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -2,
    ...CardShadow,
  },
  scanFabActive: {
    backgroundColor: Palette.primaryAccent,
  },
});
