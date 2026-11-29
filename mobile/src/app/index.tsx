import { Redirect } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Animated, Easing, StatusBar, StyleSheet, Text, View } from 'react-native';
import { BrandLogo } from '../components/ui/Common';
import { useAuth } from '../context/AuthContext';
import { Spacing } from '../theme/tokens';

const MIN_SPLASH_DURATION_MS = 1350;

export default function SplashGateScreen() {
  const { user, isLoading, hasCompletedOnboarding } = useAuth();
  const [minDelayDone, setMinDelayDone] = useState(false);

  const [logoOpacity] = useState(() => new Animated.Value(0));
  const [logoScale] = useState(() => new Animated.Value(0.86));
  const [ringScale] = useState(() => new Animated.Value(0.85));
  const [ringOpacity] = useState(() => new Animated.Value(0.35));
  const [textOpacity] = useState(() => new Animated.Value(0));
  const [textTranslateY] = useState(() => new Animated.Value(16));
  const [barShift] = useState(() => new Animated.Value(-80));

  useEffect(() => {
    const timer = setTimeout(() => setMinDelayDone(true), MIN_SPLASH_DURATION_MS);

    Animated.sequence([
      Animated.parallel([
        Animated.timing(logoOpacity, {
          toValue: 1,
          duration: 380,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.spring(logoScale, {
          toValue: 1,
          tension: 65,
          friction: 7,
          useNativeDriver: true,
        }),
      ]),
      Animated.parallel([
        Animated.timing(textOpacity, {
          toValue: 1,
          duration: 360,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(textTranslateY, {
          toValue: 0,
          duration: 360,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
    ]).start();

    const pulseLoop = Animated.loop(
      Animated.parallel([
        Animated.sequence([
          Animated.timing(ringScale, {
            toValue: 1.28,
            duration: 1300,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(ringScale, {
            toValue: 0.9,
            duration: 0,
            useNativeDriver: true,
          }),
        ]),
        Animated.sequence([
          Animated.timing(ringOpacity, {
            toValue: 0,
            duration: 1300,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(ringOpacity, {
            toValue: 0.32,
            duration: 0,
            useNativeDriver: true,
          }),
        ]),
      ])
    );

    const barLoop = Animated.loop(
      Animated.timing(barShift, {
        toValue: 140,
        duration: 1100,
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: true,
      })
    );

    pulseLoop.start();
    barLoop.start();

    return () => {
      clearTimeout(timer);
      pulseLoop.stop();
      barLoop.stop();
    };
  }, [barShift, logoOpacity, logoScale, ringOpacity, ringScale, textOpacity, textTranslateY]);

  if (!isLoading && minDelayDone) {
    if (!hasCompletedOnboarding) {
      return <Redirect href="/onboarding" />;
    }
    if (!user) {
      return <Redirect href="/(auth)/login" />;
    }
    return <Redirect href="/(tabs)" />;
  }

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" />

      <View style={styles.centerStage}>
        <View style={styles.emblemWrap}>
          <Animated.View
            style={[
              styles.pulseRing,
              { opacity: ringOpacity, transform: [{ scale: ringScale }] },
            ]}
          />
          <View style={styles.ambientGlow} />
          <Animated.View
            style={{
              opacity: logoOpacity,
              transform: [{ scale: logoScale }],
            }}
          >
            <BrandLogo size={116} />
          </Animated.View>
        </View>

        <Animated.View
          style={[
            styles.wordmarkBlock,
            { opacity: textOpacity, transform: [{ translateY: textTranslateY }] },
          ]}
        >
          <Text style={styles.title}>WarrantyWise</Text>
          <Text style={styles.subtitle}>Smart Product Warranty &amp; Repair Vault</Text>
        </Animated.View>
      </View>

      <Animated.View style={[styles.footer, { opacity: textOpacity }]}>
        <View style={styles.progressTrack}>
          <Animated.View
            style={[styles.progressThumb, { transform: [{ translateX: barShift }] }]}
          />
        </View>
        <Text style={styles.statusText}>Securing your warranty vault...</Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0F295C',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.xxxl,
    paddingBottom: Spacing.xxxl + 16,
  },
  centerStage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emblemWrap: {
    width: 170,
    height: 170,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.lg,
  },
  ambientGlow: {
    position: 'absolute',
    width: 144,
    height: 144,
    borderRadius: 72,
    backgroundColor: 'rgba(59, 130, 246, 0.16)',
  },
  pulseRing: {
    position: 'absolute',
    width: 152,
    height: 152,
    borderRadius: 76,
    borderWidth: 1.5,
    borderColor: '#60A5FA',
  },
  wordmarkBlock: {
    alignItems: 'center',
  },
  title: {
    fontSize: 31,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -0.6,
  },
  subtitle: {
    fontSize: 14,
    fontWeight: '500',
    color: '#BFDBFE',
    marginTop: 6,
    textAlign: 'center',
  },
  footer: {
    alignItems: 'center',
    gap: Spacing.sm,
  },
  progressTrack: {
    width: 136,
    height: 4,
    borderRadius: 99,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    overflow: 'hidden',
  },
  progressThumb: {
    width: 64,
    height: 4,
    borderRadius: 99,
    backgroundColor: '#34D399',
  },
  statusText: {
    fontSize: 12,
    fontWeight: '600',
    color: 'rgba(219, 234, 254, 0.78)',
    letterSpacing: 0.2,
  },
});
