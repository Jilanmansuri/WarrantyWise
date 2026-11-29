import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import * as Updates from 'expo-updates';
import React, { useEffect, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Button, Switch, TextInput } from 'react-native-paper';
import { AppCard, SectionHeader } from '../../components/ui/Common';
import { useAuth } from '../../context/AuthContext';
import {
  applyCustomApiUrl,
  authApi,
  discoverWorkingApiUrl,
  documentsApi,
  extractErrorMessage,
  productsApi,
  repairsApi,
  resolveApiBaseUrl,
} from '../../services/api';
import { generateMultiProductPdf, sharePdfFile } from '../../services/pdfService';
import { HeroShadow, Palette, Radii, Spacing } from '../../theme/tokens';

export default function ProfileScreen() {
  const router = useRouter();
  const { user, signOut, updateUserLocal } = useAuth();

  const [editModalOpen, setEditModalOpen] = useState(false);
  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [savingProfile, setSavingProfile] = useState(false);

  const [exportingPortfolio, setExportingPortfolio] = useState(false);

  const [apiModalOpen, setApiModalOpen] = useState(false);
  const [apiUrl, setApiUrl] = useState('');
  const [scanningApi, setScanningApi] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  const handleCheckOtaUpdate = async () => {
    if (__DEV__ || !Updates.isEnabled) {
      Alert.alert(
        'OTA Updates',
        `Over-the-air updates run on EAS preview/production builds.\nChannel: ${Updates.channel || 'development'}`
      );
      return;
    }
    setCheckingUpdate(true);
    try {
      const check = await Updates.checkForUpdateAsync();
      if (!check.isAvailable) {
        Alert.alert('Up to Date', 'WarrantyWise is already running the latest update.');
        return;
      }
      await Updates.fetchUpdateAsync();
      Alert.alert(
        'Update Downloaded',
        'A new update is ready. Restart WarrantyWise now to apply it?',
        [
          { text: 'Later', style: 'cancel' },
          { text: 'Restart Now', onPress: () => void Updates.reloadAsync() },
        ]
      );
    } catch (err) {
      Alert.alert('Update Check Failed', extractErrorMessage(err));
    } finally {
      setCheckingUpdate(false);
    }
  };

  useEffect(() => {
    void resolveApiBaseUrl().then(setApiUrl);
  }, []);

  const handleSaveProfile = async () => {
    if (name.trim().length < 2) {
      Alert.alert('Invalid Name', 'Name must be at least 2 characters.');
      return;
    }
    setSavingProfile(true);
    try {
      const updated = await authApi.updateProfile({
        name: name.trim(),
        phone: phone.trim(),
      });
      updateUserLocal(updated);
      setEditModalOpen(false);
    } catch (err) {
      Alert.alert('Update Failed', extractErrorMessage(err));
    } finally {
      setSavingProfile(false);
    }
  };

  const handleTogglePrivacy = async (
    field: 'privacyHideAmounts' | 'privacyBiometricLock',
    value: boolean
  ) => {
    try {
      const updated = await authApi.updateProfile({ [field]: value });
      updateUserLocal(updated);
    } catch (err) {
      Alert.alert('Error', extractErrorMessage(err));
    }
  };

  const handleThemeChange = async (themePreference: 'light' | 'system') => {
    try {
      const updated = await authApi.updateProfile({ themePreference });
      updateUserLocal(updated);
    } catch (err) {
      Alert.alert('Error', extractErrorMessage(err));
    }
  };

  const handleExportPortfolioPdf = async () => {
    setExportingPortfolio(true);
    try {
      const [products, repairs, documents] = await Promise.all([
        productsApi.list({ sort: 'purchaseDate_desc' }),
        repairsApi.listAll(),
        documentsApi.list(),
      ]);
      if (products.length === 0) {
        Alert.alert('No Products', 'Add at least one product before exporting a PDF report.');
        return;
      }
      const pdfUri = await generateMultiProductPdf({ products, repairs, documents });
      await sharePdfFile(pdfUri, 'WarrantyWise Portfolio Report');
    } catch (err) {
      Alert.alert('Export Failed', extractErrorMessage(err));
    } finally {
      setExportingPortfolio(false);
    }
  };

  const handleSaveApiUrl = async () => {
    const resolved = await applyCustomApiUrl(apiUrl);
    setApiUrl(resolved);
    setApiModalOpen(false);
    Alert.alert('API URL Saved', `Future requests will use ${resolved}`);
  };

  const handleAutoDetectApiUrl = async () => {
    setScanningApi(true);
    try {
      const found = await discoverWorkingApiUrl({ forceSubnetScan: true });
      if (found) {
        setApiUrl(found);
        setApiModalOpen(false);
        Alert.alert('Server Connected', `Detected backend at ${found}`);
      } else {
        Alert.alert(
          'Server Not Found',
          'Ensure backend is running on port 5000 and Windows Firewall allows connections.'
        );
      }
    } finally {
      setScanningApi(false);
    }
  };

  const handleLogout = () => {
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
  };

  const initials = (user?.name || 'U')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      {/* Executive Navy Account Hero Card */}
      <View style={styles.heroAccountCard}>
        <View style={styles.heroGlow} />
        <View style={styles.profileHeader}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initials}</Text>
          </View>
          <View style={styles.profileInfo}>
            <View style={styles.vaultMemberTag}>
              <MaterialCommunityIcons name="shield-check" size={12} color="#34D399" />
              <Text style={styles.vaultMemberText}>WARRANTYWISE VAULT</Text>
            </View>
            <Text style={styles.userName} numberOfLines={1}>{user?.name}</Text>
            <Text style={styles.userEmail} numberOfLines={1}>{user?.email}</Text>
            {user?.phone ? <Text style={styles.userPhone}>{user.phone}</Text> : null}
          </View>
          <Pressable
            onPress={() => {
              setName(user?.name || '');
              setPhone(user?.phone || '');
              setEditModalOpen(true);
            }}
            style={({ pressed }) => [styles.editHeroBtn, pressed && { opacity: 0.85 }]}
          >
            <MaterialCommunityIcons name="pencil-outline" size={15} color="#FFFFFF" />
            <Text style={styles.editHeroText}>Edit</Text>
          </Pressable>
        </View>
      </View>

      {/* Reports, Lifecycle Tools & Notifications */}
      <SectionHeader title="Lifecycle & Reports" />
      <AppCard noPadding style={styles.groupCard}>
        <MenuRow
          icon="file-pdf-box"
          iconColor={Palette.danger}
          iconBg={Palette.dangerBg}
          title="Export Multi-Product PDF Report"
          subtitle={exportingPortfolio ? 'Generating PDF...' : 'Share or save complete warranty portfolio'}
          onPress={handleExportPortfolioPdf}
        />
        {(
          [
            ['calendar-month-outline', '#0F766E', '#CCFBF1', 'Warranty & Service Calendar', 'Monthly expiries, maintenance & AMC', '/calendar'],
            ['file-certificate-outline', '#047857', '#D1FAE5', 'AMC Contracts Tracker', 'Annual Maintenance Contracts & visits', '/amc'],
            ['tools', '#B45309', '#FEF3C7', 'Smart Maintenance Reminders', 'Recurring service schedules & history', '/maintenance'],
            ['clipboard-check-outline', '#6D28D9', '#EDE9FE', 'Warranty Claim Assistant', 'Checklists, reference numbers & status', '/claims'],
            ['account-group-outline', '#BE185D', '#FCE7F3', 'Family Product Vault', 'Share warranties across family members', '/family'],
            ['cloud-sync-outline', '#1D4ED8', '#DBEAFE', 'Offline Cache & Sync Queue', 'Inspect offline changes and sync status', '/offline'],
            ['bell-cog-outline', Palette.primary, Palette.primaryLight, 'Notification Settings', 'Configure 30d/7d/1d expiry & AMC alerts', '/notifications'],
          ] as const
        ).map(([icon, iconColor, iconBg, title, subtitle, route], idx, arr) => (
          <MenuRow
            key={route}
            icon={icon}
            iconColor={iconColor}
            iconBg={iconBg}
            title={title}
            subtitle={subtitle}
            onPress={() => router.push(route)}
            isLast={idx === arr.length - 1}
          />
        ))}
      </AppCard>

      {/* Theme Settings */}
      <SectionHeader title="Appearance & Privacy" />
      <AppCard>
        <Text style={styles.sectionTitle}>Theme Preference</Text>
        <Text style={styles.sectionSub}>
          WarrantyWise uses a clean light executive theme with dark navy accents.
        </Text>
        <View style={styles.themeRow}>
          <Button
            mode={user?.themePreference !== 'system' ? 'contained' : 'outlined'}
            buttonColor={user?.themePreference !== 'system' ? Palette.primary : undefined}
            onPress={() => void handleThemeChange('light')}
            style={styles.themeBtn}
          >
            Light (Default)
          </Button>
          <Button
            mode={user?.themePreference === 'system' ? 'contained' : 'outlined'}
            buttonColor={user?.themePreference === 'system' ? Palette.primary : undefined}
            onPress={() => void handleThemeChange('system')}
            style={styles.themeBtn}
          >
            Follow System
          </Button>
        </View>
      </AppCard>

      {/* Privacy Settings */}
      <AppCard>
        <Text style={styles.sectionTitle}>Privacy &amp; Security</Text>
        <View style={styles.switchRow}>
          <View style={styles.switchBody}>
            <Text style={styles.switchTitle}>Mask Purchase &amp; Repair Amounts</Text>
            <Text style={styles.switchSub}>Hide monetary prices on dashboard and lists</Text>
          </View>
          <Switch
            value={Boolean(user?.privacyHideAmounts)}
            onValueChange={(v) => void handleTogglePrivacy('privacyHideAmounts', v)}
            color={Palette.primary}
          />
        </View>
        <View style={styles.switchRow}>
          <View style={styles.switchBody}>
            <Text style={styles.switchTitle}>Require Re-auth for Sensitive Actions</Text>
            <Text style={styles.switchSub}>Keep stored tokens isolated in device SecureStore</Text>
          </View>
          <Switch
            value={Boolean(user?.privacyBiometricLock)}
            onValueChange={(v) => void handleTogglePrivacy('privacyBiometricLock', v)}
            color={Palette.primary}
          />
        </View>
      </AppCard>

      {/* Server & About */}
      <SectionHeader title="System & Connection" />
      <AppCard noPadding style={styles.groupCard}>
        <MenuRow
          icon="server-network"
          iconColor="#0F766E"
          iconBg="#CCFBF1"
          title="Backend API Server URL"
          subtitle={apiUrl}
          onPress={() => setApiModalOpen(true)}
        />
        <MenuRow
          icon="cloud-download-outline"
          iconColor="#1D4ED8"
          iconBg="#DBEAFE"
          title="Check for App Updates"
          subtitle={
            checkingUpdate
              ? 'Checking for OTA updates...'
              : Updates.channel
                ? `OTA Channel: ${Updates.channel}`
                : 'Fetch latest over-the-air update'
          }
          onPress={() => void handleCheckOtaUpdate()}
        />
        <MenuRow
          icon="information-outline"
          iconColor={Palette.primary}
          iconBg={Palette.primaryLight}
          title="About WarrantyWise"
          subtitle="Version 1.0.0 • Smart Warranty & Repair Management"
          onPress={() =>
            Alert.alert(
              'About WarrantyWise',
              'WarrantyWise v1.0.0\n\nHelps you securely store purchase invoices, track warranty expiry dates with leap-year precision, maintain product repair timelines, evaluate claim readiness, and export PDF reports.'
            )
          }
          isLast
        />
      </AppCard>

      <Button
        mode="outlined"
        icon="logout"
        textColor={Palette.danger}
        onPress={handleLogout}
        style={styles.logoutBtn}
        contentStyle={{ height: 48 }}
      >
        Log Out
      </Button>

      {/* Edit Profile Modal */}
      <Modal visible={editModalOpen} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Edit Profile</Text>
            <TextInput
              mode="outlined"
              label="Full Name *"
              value={name}
              onChangeText={setName}
              style={styles.modalInput}
              outlineStyle={styles.outline}
            />
            <TextInput
              mode="outlined"
              label="Phone Number"
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
              style={styles.modalInput}
              outlineStyle={styles.outline}
            />
            <View style={styles.modalBtns}>
              <Button mode="text" onPress={() => setEditModalOpen(false)}>
                Cancel
              </Button>
              <Button
                mode="contained"
                loading={savingProfile}
                disabled={savingProfile}
                buttonColor={Palette.primary}
                onPress={handleSaveProfile}
              >
                Save
              </Button>
            </View>
          </View>
        </View>
      </Modal>

      {/* API URL Modal */}
      <Modal visible={apiModalOpen} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Backend API URL</Text>
            <Text style={styles.sectionSub}>
              Enter an IP address (e.g. 192.168.1.130) or full URL. Leave blank to reset to default.
            </Text>
            <TextInput
              mode="outlined"
              label="Server IP or API URL"
              placeholder="192.168.1.130 or http://192.168.1.130:5000/api"
              value={apiUrl}
              onChangeText={setApiUrl}
              autoCapitalize="none"
              autoCorrect={false}
              style={[styles.modalInput, { marginTop: Spacing.md }]}
              outlineStyle={styles.outline}
            />
            <View style={styles.modalBtns}>
              <Button
                mode="text"
                loading={scanningApi}
                disabled={scanningApi}
                onPress={handleAutoDetectApiUrl}
              >
                Auto-Find
              </Button>
              <Button mode="text" onPress={() => setApiModalOpen(false)}>
                Cancel
              </Button>
              <Button
                mode="contained"
                buttonColor={Palette.primary}
                disabled={scanningApi}
                onPress={handleSaveApiUrl}
              >
                Save URL
              </Button>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

function MenuRow({
  icon,
  iconColor = Palette.primary,
  iconBg = Palette.primaryLight,
  title,
  subtitle,
  onPress,
  isLast = false,
}: {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  iconColor?: string;
  iconBg?: string;
  title: string;
  subtitle: string;
  onPress: () => void;
  isLast?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.menuRow,
        isLast && styles.menuRowLast,
        pressed && styles.menuRowPressed,
      ]}
    >
      <View style={[styles.menuIcon, { backgroundColor: iconBg }]}>
        <MaterialCommunityIcons name={icon} size={20} color={iconColor} />
      </View>
      <View style={styles.menuText}>
        <Text style={styles.menuTitle}>{title}</Text>
        <Text style={styles.menuSub} numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
      <MaterialCommunityIcons name="chevron-right" size={20} color={Palette.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Palette.background },
  content: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.xxxl },
  heroAccountCard: {
    backgroundColor: Palette.primary,
    borderRadius: Radii.xl,
    padding: Spacing.xl,
    overflow: 'hidden',
    ...HeroShadow,
  },
  heroGlow: {
    position: 'absolute',
    width: 160,
    height: 160,
    borderRadius: 80,
    backgroundColor: 'rgba(59, 130, 246, 0.2)',
    top: -60,
    right: -40,
  },
  profileHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  avatar: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: '#FFFFFF', fontSize: 19, fontWeight: '800' },
  profileInfo: { flex: 1 },
  vaultMemberTag: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 2 },
  vaultMemberText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.8, color: '#34D399' },
  userName: { fontSize: 19, fontWeight: '800', color: '#FFFFFF' },
  userEmail: { fontSize: 13, color: '#DBEAFE' },
  userPhone: { fontSize: 12, color: '#93C5FD', marginTop: 2 },
  editHeroBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.25)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  editHeroText: { fontSize: 12, fontWeight: '700', color: '#FFFFFF' },
  groupCard: { overflow: 'hidden' },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.lg,
    gap: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Palette.border,
  },
  menuRowLast: { borderBottomWidth: 0 },
  menuRowPressed: { backgroundColor: Palette.surfaceMuted },
  menuIcon: {
    width: 38,
    height: 38,
    borderRadius: Radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuText: { flex: 1 },
  menuTitle: { fontSize: 14, fontWeight: '700', color: Palette.textPrimary },
  menuSub: { fontSize: 12, color: Palette.textSecondary, marginTop: 2 },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: Palette.textPrimary },
  sectionSub: { fontSize: 12, color: Palette.textSecondary, marginTop: 3 },
  themeRow: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.md },
  themeBtn: { flex: 1, borderRadius: Radii.md },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: Spacing.md,
    paddingTop: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: Palette.border,
    gap: Spacing.md,
  },
  switchBody: { flex: 1 },
  switchTitle: { fontSize: 14, fontWeight: '600', color: Palette.textPrimary },
  switchSub: { fontSize: 12, color: Palette.textMuted, marginTop: 2 },
  logoutBtn: { borderRadius: Radii.md, borderColor: Palette.danger, marginTop: Spacing.sm },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    padding: Spacing.lg,
  },
  modalCard: { backgroundColor: Palette.surface, borderRadius: Radii.lg, padding: Spacing.xl },
  modalTitle: { fontSize: 18, fontWeight: '800', color: Palette.textPrimary, marginBottom: Spacing.sm },
  modalInput: { marginBottom: Spacing.md, backgroundColor: Palette.surface },
  outline: { borderRadius: Radii.md },
  modalBtns: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.sm },
});
