import { Link, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  Alert,
  Animated,
  Easing,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Button, TextInput } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppCard, BrandLogo, ErrorBanner } from '../../components/ui/Common';
import { useAuth } from '../../context/AuthContext';
import { applyCustomApiUrl, discoverWorkingApiUrl, resolveApiBaseUrl } from '../../services/api';
import { Palette, Radii, Spacing } from '../../theme/tokens';

export default function LoginScreen() {
  const router = useRouter();
  const { signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [serverModalOpen, setServerModalOpen] = useState(false);
  const [serverInput, setServerInput] = useState('');
  const [currentApiUrl, setCurrentApiUrl] = useState('');
  const [scanningServer, setScanningServer] = useState(false);
  const [headerOpacity] = useState(() => new Animated.Value(0));
  const [headerScale] = useState(() => new Animated.Value(0.92));

  useEffect(() => {
    Animated.parallel([
      Animated.timing(headerOpacity, {
        toValue: 1,
        duration: 400,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.spring(headerScale, {
        toValue: 1,
        tension: 70,
        friction: 8,
        useNativeDriver: true,
      }),
    ]).start();
  }, [headerOpacity, headerScale]);

  useEffect(() => {
    void discoverWorkingApiUrl()
      .then((found) => found || resolveApiBaseUrl())
      .then((url) => {
        setCurrentApiUrl(url);
        setServerInput(url);
      });
  }, []);

  const handleSaveServerUrl = async (rawOverride?: string) => {
    const resolved = await applyCustomApiUrl(rawOverride ?? serverInput);
    setCurrentApiUrl(resolved);
    setServerInput(resolved);
    setServerModalOpen(false);
    Alert.alert('Server Updated', `App will connect to ${resolved}`);
  };

  const handleAutoDetectServer = async () => {
    setScanningServer(true);
    try {
      const found = await discoverWorkingApiUrl({ forceSubnetScan: true });
      if (found) {
        setCurrentApiUrl(found);
        setServerInput(found);
        setServerModalOpen(false);
        Alert.alert('Server Connected', `Detected backend at ${found}`);
      } else {
        Alert.alert(
          'Server Not Found',
          'Ensure your backend is running on port 5000, both devices share the same Wi-Fi, and Windows Firewall allows port 5000.'
        );
      }
    } finally {
      setScanningServer(false);
    }
  };

  const handleLogin = async () => {
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !/^\S+@\S+\.\S+$/.test(trimmedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      await signIn(trimmedEmail, password);
      router.replace('/(tabs)');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          <Animated.View
            style={[
              styles.header,
              { opacity: headerOpacity, transform: [{ scale: headerScale }] },
            ]}
          >
            <View style={styles.logoWrap}>
              <BrandLogo size={76} framed />
            </View>
            <Text style={styles.title}>Welcome back</Text>
            <Text style={styles.subtitle}>
              Sign in to manage your product warranties, invoices, and repairs.
            </Text>
          </Animated.View>

          <AppCard>
            {error ? <ErrorBanner message={error} /> : null}

            <TextInput
              mode="outlined"
              label="Email Address"
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              style={styles.input}
              outlineStyle={styles.outline}
              left={<TextInput.Icon icon="email-outline" />}
            />

            <TextInput
              mode="outlined"
              label="Password"
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPassword}
              autoComplete="password"
              style={styles.input}
              outlineStyle={styles.outline}
              left={<TextInput.Icon icon="lock-outline" />}
              right={
                <TextInput.Icon
                  icon={showPassword ? 'eye-off-outline' : 'eye-outline'}
                  onPress={() => setShowPassword((prev) => !prev)}
                />
              }
            />

            <View style={styles.forgotRow}>
              <Link href="/(auth)/forgot-password" asChild>
                <Button mode="text" compact textColor={Palette.primaryAccent}>
                  Forgot Password?
                </Button>
              </Link>
            </View>

            <Button
              mode="contained"
              onPress={handleLogin}
              loading={submitting}
              disabled={submitting}
              buttonColor={Palette.primary}
              style={styles.submitBtn}
              contentStyle={styles.submitContent}
            >
              Sign In
            </Button>
          </AppCard>

          <View style={styles.footerRow}>
            <Text style={styles.footerText}>New to WarrantyWise?</Text>
            <Link href="/(auth)/register" asChild>
              <Button mode="text" compact textColor={Palette.primary}>
                Create Account
              </Button>
            </Link>
          </View>

          <Button
            mode="text"
            compact
            icon="server-network"
            textColor={Palette.textSecondary}
            onPress={() => setServerModalOpen(true)}
            style={styles.serverBtn}
          >
            {currentApiUrl ? `Server: ${currentApiUrl}` : 'Configure Server IP'}
          </Button>
        </ScrollView>
      </KeyboardAvoidingView>

      <Modal visible={serverModalOpen} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Connect by IP Address</Text>
            <Text style={styles.modalSub}>
              Enter your computer&apos;s LAN IP (e.g. 10.144.190.60) or tap Auto IP.
            </Text>
            <TextInput
              mode="outlined"
              label="Server IP or URL"
              placeholder="10.144.190.60"
              value={serverInput}
              onChangeText={setServerInput}
              autoCapitalize="none"
              autoCorrect={false}
              style={styles.input}
              outlineStyle={styles.outline}
            />
            <View style={styles.modalBtns}>
              <Button
                mode="text"
                loading={scanningServer}
                disabled={scanningServer}
                onPress={handleAutoDetectServer}
              >
                Auto-Find
              </Button>
              <Button mode="text" onPress={() => setServerModalOpen(false)}>
                Cancel
              </Button>
              <Button
                mode="contained"
                buttonColor={Palette.primary}
                disabled={scanningServer}
                onPress={() => handleSaveServerUrl()}
              >
                Save
              </Button>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: Palette.background,
  },
  flex: {
    flex: 1,
  },
  scroll: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: Spacing.xl,
  },
  header: {
    alignItems: 'center',
    marginBottom: Spacing.xxl,
  },
  logoWrap: {
    marginBottom: Spacing.md,
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    color: Palette.textPrimary,
  },
  subtitle: {
    fontSize: 14,
    color: Palette.textSecondary,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 20,
  },
  input: {
    marginBottom: Spacing.md,
    backgroundColor: Palette.surface,
  },
  outline: {
    borderRadius: Radii.md,
  },
  forgotRow: {
    alignItems: 'flex-end',
    marginBottom: Spacing.md,
  },
  submitBtn: {
    borderRadius: Radii.md,
  },
  submitContent: {
    height: 48,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: Spacing.xl,
  },
  footerText: {
    color: Palette.textSecondary,
    fontSize: 14,
  },
  serverBtn: {
    marginTop: Spacing.sm,
    alignSelf: 'center',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'center',
    padding: Spacing.xl,
  },
  modalCard: {
    backgroundColor: Palette.surface,
    borderRadius: Radii.xl,
    padding: Spacing.xl,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: Palette.textPrimary,
  },
  modalSub: {
    fontSize: 12,
    color: Palette.textSecondary,
    marginTop: 4,
    marginBottom: Spacing.md,
  },
  modalBtns: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
});
