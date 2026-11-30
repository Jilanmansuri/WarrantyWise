import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as Updates from 'expo-updates';
import React, { useEffect } from 'react';
import { Alert } from 'react-native';
import { PaperProvider } from 'react-native-paper';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { DrawerProvider } from '../components/ui/AppDrawer';
import { AuthProvider, useAuth } from '../context/AuthContext';
import { OfflineProvider } from '../context/OfflineContext';
import { ThemeProvider, useAppTheme } from '../context/ThemeContext';
import { darkPaperTheme, paperTheme } from '../theme/tokens';

SplashScreen.preventAutoHideAsync().catch(() => undefined);

function AppShell() {
  const { isLoading } = useAuth();
  const { colors, isDark } = useAppTheme();

  useEffect(() => {
    if (!isLoading) SplashScreen.hideAsync().catch(() => undefined);
  }, [isLoading]);

  useEffect(() => {
    if (__DEV__ || !Updates.isEnabled) return;
    let active = true;
    (async () => {
      try {
        const result = await Updates.checkForUpdateAsync();
        if (!result.isAvailable || !active) return;
        await Updates.fetchUpdateAsync();
        if (!active) return;
        Alert.alert(
          'Update Available',
          'A new WarrantyWise update has been downloaded. Restart now to apply it?',
          [
            { text: 'Later', style: 'cancel' },
            { text: 'Restart Now', onPress: () => void Updates.reloadAsync() },
          ]
        );
      } catch {
        // Non-blocking background OTA check
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  return (
    <PaperProvider theme={isDark ? darkPaperTheme : paperTheme}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.surface },
          headerTintColor: colors.primary,
          headerTitleStyle: { fontWeight: '700', fontSize: 17 },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.background },
          animation: 'slide_from_right',
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="onboarding" options={{ headerShown: false }} />
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="products/[id]" options={{ title: 'Product Lifecycle', headerBackTitle: 'Back' }} />
        <Stack.Screen name="products/form" options={{ title: 'Product Details', headerBackTitle: 'Cancel' }} />
        <Stack.Screen name="repairs/form" options={{ title: 'Repair Record', headerBackTitle: 'Cancel' }} />
        <Stack.Screen name="notifications" options={{ title: 'Notifications & Reminders', headerBackTitle: 'Back' }} />
        <Stack.Screen name="calendar" options={{ title: 'Warranty & Service Calendar', headerBackTitle: 'Back' }} />
        <Stack.Screen name="amc" options={{ title: 'AMC Contracts', headerBackTitle: 'Back' }} />
        <Stack.Screen name="maintenance" options={{ title: 'Smart Maintenance', headerBackTitle: 'Back' }} />
        <Stack.Screen name="claims" options={{ title: 'Warranty Claim Assistant', headerBackTitle: 'Back' }} />
        <Stack.Screen name="family" options={{ title: 'Family Product Vault', headerBackTitle: 'Back' }} />
        <Stack.Screen name="qr/[token]" options={{ title: 'QR Product Identity', headerBackTitle: 'Back' }} />
        <Stack.Screen name="offline" options={{ title: 'Offline Sync & Queue', headerBackTitle: 'Back' }} />
      </Stack>
    </PaperProvider>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <ThemeProvider>
          <OfflineProvider>
            <DrawerProvider>
              <AppShell />
            </DrawerProvider>
          </OfflineProvider>
        </ThemeProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
