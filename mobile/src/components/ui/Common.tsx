import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  Image,
  ImageStyle,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { Button, TextInput, TextInputProps } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { ClipPath, Defs, LinearGradient, Path, Polyline, Rect, Stop } from 'react-native-svg';
import { useOffline } from '../../context/OfflineContext';
import { useAppTheme, useThemedStyles } from '../../context/ThemeContext';
import { resolveApiBaseUrl } from '../../services/api';
import { getAuthToken } from '../../services/storage';
import { CardShadow, Radii, Spacing, ThemePalette } from '../../theme/tokens';
import { CostAnalysisResult, RepairStatus, WarrantyStatus } from '../../types';
import { formatCurrency } from '../../utils/dateUtils';

export function AppCard({
  children,
  style,
  noPadding = false,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  noPadding?: boolean;
}) {
  const styles = useThemedStyles(createStyles);
  return <View style={[styles.card, !noPadding && styles.padded, style]}>{children}</View>;
}

function getStatusColors(status: string, colors: ThemePalette): { bg: string; text: string } {
  switch (status) {
    case 'Active':
    case 'Completed':
    case 'Approved':
    case 'Resolved':
      return { bg: colors.successBg, text: colors.success };
    case 'Expiring Soon':
    case 'In Progress':
    case 'Pending':
    case 'Submitted':
    case 'Under Review':
    case 'Documents Pending':
      return { bg: colors.warningBg, text: colors.warning };
    case 'Expired':
    case 'Cancelled':
    case 'Rejected':
    case 'Overdue':
      return { bg: colors.dangerBg, text: colors.danger };
    default:
      return { bg: colors.infoBg, text: colors.info };
  }
}

export function StatusBadge({ status }: { status: WarrantyStatus | RepairStatus | string }) {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const badgeColors = getStatusColors(status, colors);
  return (
    <View style={[styles.badge, { backgroundColor: badgeColors.bg, borderColor: `${badgeColors.text}28` }]}>
      <View style={[styles.dot, { backgroundColor: badgeColors.text }]} />
      <Text style={[styles.badgeLabel, { color: badgeColors.text }]}>{status}</Text>
    </View>
  );
}

/** Maps a product category label to a fitting MaterialCommunityIcons glyph name. */
export function getCategoryIcon(category?: string): keyof typeof MaterialCommunityIcons.glyphMap {
  const normalized = (category || '').toLowerCase();
  if (normalized.includes('laptop') || normalized.includes('computer')) return 'laptop';
  if (normalized.includes('phone') || normalized.includes('mobile') || normalized.includes('tablet')) {
    return 'cellphone';
  }
  if (normalized.includes('tv') || normalized.includes('audio') || normalized.includes('headphone')) {
    return 'television';
  }
  if (normalized.includes('kitchen') || normalized.includes('appliance')) return 'fridge-outline';
  if (normalized.includes('camera')) return 'camera-outline';
  if (normalized.includes('watch') || normalized.includes('wearable')) return 'watch-variant';
  if (normalized.includes('furniture') || normalized.includes('home')) return 'sofa-outline';
  if (normalized.includes('automotive') || normalized.includes('vehicle')) return 'car-outline';
  return 'devices';
}

export function SectionHeader({
  title,
  actionLabel,
  onAction,
}: {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionHeaderTitle}>{title}</Text>
      {actionLabel && onAction ? (
        <Pressable onPress={onAction} hitSlop={8}>
          <Text style={styles.sectionHeaderAction}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function StatCard({
  label,
  value,
  icon,
  accentColor,
  accentBg,
  onPress,
}: {
  label: string;
  value: number | string;
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  accentColor?: string;
  accentBg?: string;
  onPress?: () => void;
}) {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const resolvedColor = accentColor ?? colors.primary;
  const resolvedBg = accentBg ?? colors.primaryLight;
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [styles.statCard, pressed && onPress && styles.pressed]}
    >
      <View style={styles.statTopRow}>
        <View style={[styles.statIconWrap, { backgroundColor: resolvedBg }]}>
          <MaterialCommunityIcons name={icon} size={20} color={resolvedColor} />
        </View>
        {onPress ? <MaterialCommunityIcons name="chevron-right" size={16} color={colors.textMuted} /> : null}
      </View>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

export function EmptyState({
  icon,
  title,
  subtitle,
  actionLabel,
  onAction,
}: {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  title: string;
  subtitle: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.emptyContainer}>
      <View style={styles.emptyHalo}>
        <View style={styles.emptyIconCircle}>
          <MaterialCommunityIcons name={icon} size={32} color={colors.primary} />
        </View>
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptySubtitle}>{subtitle}</Text>
      {actionLabel && onAction ? (
        <Button
          mode="contained"
          onPress={onAction}
          style={styles.emptyBtn}
          buttonColor={colors.buttonBg}
          contentStyle={{ paddingHorizontal: Spacing.md }}
        >
          {actionLabel}
        </Button>
      ) : null}
    </View>
  );
}

export function ErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.errorContainer}>
      <View style={styles.errorRow}>
        <MaterialCommunityIcons name="alert-circle-outline" size={20} color={colors.danger} />
        <Text style={styles.errorText}>{message}</Text>
      </View>
      {onRetry ? (
        <Button mode="text" compact textColor={colors.danger} onPress={onRetry}>
          Retry
        </Button>
      ) : null}
    </View>
  );
}

export function OfflineBanner() {
  const router = useRouter();
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const { isOnline, isSyncing, pendingCount, conflictCount } = useOffline();

  if (isOnline && !isSyncing && pendingCount === 0 && conflictCount === 0) {
    return null;
  }

  const bg = conflictCount > 0 ? colors.dangerBg : !isOnline ? colors.warningBg : colors.infoBg;
  const fg = conflictCount > 0 ? colors.danger : !isOnline ? colors.warning : colors.info;
  const icon =
    conflictCount > 0
      ? 'alert-outline'
      : !isOnline
        ? 'cloud-off-outline'
        : isSyncing
          ? 'cloud-sync-outline'
          : 'cloud-upload-outline';

  const message =
    conflictCount > 0
      ? `${conflictCount} sync conflict(s) need review`
      : !isOnline
        ? `Offline Mode • Viewing cached data${pendingCount > 0 ? ` (${pendingCount} queued)` : ''}`
        : isSyncing
          ? 'Synchronizing offline changes...'
          : `${pendingCount} change(s) ready to sync`;

  return (
    <Pressable onPress={() => router.push('/offline')} style={[styles.offlineBanner, { backgroundColor: bg }]}>
      <View style={styles.offlineLeft}>
        <MaterialCommunityIcons name={icon} size={18} color={fg} />
        <Text style={[styles.offlineText, { color: fg }]}>{message}</Text>
      </View>
      <Text style={[styles.offlineLink, { color: fg }]}>Details</Text>
    </Pressable>
  );
}

export function AuthImage({
  uri,
  style,
}: {
  uri: string;
  style: StyleProp<ImageStyle>;
}) {
  const { colors } = useAppTheme();
  const [resolved, setResolved] = useState<{ uri: string; headers?: Record<string, string> } | null>(
    null
  );

  useEffect(() => {
    let active = true;
    (async () => {
      if (!uri) {
        if (active) setResolved(null);
        return;
      }
      if (/^(https?:|file:|content:|data:)/i.test(uri)) {
        if (active) setResolved({ uri });
        return;
      }
      const [baseUrl, token] = await Promise.all([resolveApiBaseUrl(), getAuthToken()]);
      const origin = baseUrl.replace(/\/api$/, '');
      const fullUri = uri.startsWith('/') ? `${origin}${uri}` : `${origin}/${uri}`;
      if (active) {
        setResolved({
          uri: fullUri,
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        });
      }
    })();
    return () => {
      active = false;
    };
  }, [uri]);

  if (!resolved) return <View style={[style, { backgroundColor: colors.surfaceMuted }]} />;
  return <Image source={resolved} style={style} />;
}

export function LoadingSkeleton({ cards = 3 }: { cards?: number }) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={{ gap: Spacing.md }}>
      {Array.from({ length: cards }).map((_, idx) => (
        <AppCard key={idx}>
          <View style={[styles.skelBar, { width: '58%', height: 16 }]} />
          <View style={[styles.skelBar, { width: '85%', height: 12, marginTop: 10 }]} />
          <View style={[styles.skelBar, { width: '40%', height: 12, marginTop: 8 }]} />
        </AppCard>
      ))}
    </View>
  );
}

export function FormInput({
  half,
  style,
  ...props
}: TextInputProps & { half?: boolean }) {
  const styles = useThemedStyles(createStyles);
  return (
    <TextInput
      mode="outlined"
      style={[styles.formInput, half && { flex: 1 }, style]}
      outlineStyle={styles.formOutline}
      {...props}
    />
  );
}

export function FormContainer({
  children,
  contentContainerStyle,
}: {
  children: React.ReactNode;
  contentContainerStyle?: StyleProp<ViewStyle>;
}) {
  const insets = useSafeAreaInsets();
  const styles = useThemedStyles(createStyles);
  return (
    <KeyboardAvoidingView
      style={styles.formFlex}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 88 : 0}
    >
      <ScrollView
        style={styles.formContainer}
        contentContainerStyle={[
          styles.formContent,
          { paddingBottom: Spacing.xxxl + insets.bottom },
          contentContainerStyle,
        ]}
        keyboardShouldPersistTaps="handled"
      >
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export function CostBreakdownChart({
  analysis,
  hideAmounts = false,
}: {
  analysis: CostAnalysisResult;
  hideAmounts?: boolean;
}) {
  const styles = useThemedStyles(createStyles);
  const total = analysis.totalOwnershipCost || 1;
  const barWidth = 300;
  const segments = analysis.breakdown
    .filter((b) => b.amount > 0)
    .reduce<{ key: string; x: number; width: number; color: string }[]>((acc, item) => {
      const prev = acc[acc.length - 1];
      const x = prev ? prev.x + prev.width : 0;
      acc.push({ key: item.key, x, width: Math.max(4, (item.amount / total) * barWidth), color: item.color });
      return acc;
    }, []);

  return (
    <View style={{ marginTop: Spacing.sm }}>
      {segments.length > 0 ? (
        <View style={styles.chartBarWrap}>
          <Svg width="100%" height={18} viewBox={`0 0 ${barWidth} 18`}>
            {segments.map((seg) => (
              <Rect key={seg.key} x={seg.x} y={0} width={seg.width} height={18} rx={3} fill={seg.color} />
            ))}
          </Svg>
        </View>
      ) : (
        <View style={styles.chartEmpty} />
      )}
      <View style={{ gap: 8 }}>
        {analysis.breakdown.map((item) => (
          <View key={item.key} style={styles.chartLegendRow}>
            <View style={styles.chartLegendLeft}>
              <View style={[styles.chartSwatch, { backgroundColor: item.color }]} />
              <Text style={styles.chartLegendLabel}>{item.label}</Text>
            </View>
            <Text style={styles.chartLegendVal}>
              {formatCurrency(item.amount, analysis.currency, hideAmounts)} ({item.percent}%)
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const OUTER_SHIELD_PATH =
  'M50 13.9 C61.0 15.7 72.9 21.0 81.7 24.5 C82.6 34.6 82.6 42.1 81.7 49.1 C79.9 65.8 68.5 79.9 50 87.8 C31.5 79.9 20.1 65.8 18.3 49.1 C17.4 42.1 17.4 34.6 18.3 24.5 C27.1 21.0 39.0 15.7 50 13.9 Z';
const INNER_SHIELD_PATH =
  'M50 22.6 C58.4 23.9 67.4 27.9 74.1 30.6 C74.7 38.3 74.7 44.0 74.1 49.3 C72.7 62.0 64.0 72.7 50 78.8 C36.0 72.7 27.3 62.0 25.9 49.3 C25.3 44.0 25.3 38.3 25.9 30.6 C32.6 27.9 41.6 23.9 50 22.6 Z';

/** Vector WarrantyWise protection shield emblem matching app icon and splash artwork. */
export function BrandLogo({
  size = 64,
  framed = false,
}: {
  size?: number;
  framed?: boolean;
}) {
  const uid = React.useId().replace(/:/g, '');
  const gradId = `wwInnerGrad_${uid}`;
  const bgGradId = `wwFrameGrad_${uid}`;
  const clipId = `wwFacetClip_${uid}`;

  return (
    <View
      style={
        framed
          ? {
              width: size,
              height: size,
              borderRadius: Math.round(size * 0.27),
              overflow: 'hidden',
              alignItems: 'center',
              justifyContent: 'center',
              ...CardShadow,
            }
          : { width: size, height: size, alignItems: 'center', justifyContent: 'center' }
      }
    >
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Defs>
          <LinearGradient id={bgGradId} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#153880" />
            <Stop offset="1" stopColor="#0A1B42" />
          </LinearGradient>
          <LinearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#1D4ED8" />
            <Stop offset="1" stopColor="#0B1F4A" />
          </LinearGradient>
          <ClipPath id={clipId}>
            <Path d={INNER_SHIELD_PATH} />
          </ClipPath>
        </Defs>
        {framed ? <Rect x={0} y={0} width={100} height={100} rx={27} fill={`url(#${bgGradId})`} /> : null}
        <Path d={OUTER_SHIELD_PATH} fill="#FFFFFF" />
        <Path d={INNER_SHIELD_PATH} fill={`url(#${gradId})`} />
        <Rect x={0} y={0} width={50} height={100} fill="rgba(147,197,253,0.12)" clipPath={`url(#${clipId})`} />
        <Polyline
          points="37.2,51.3 46.9,61.4 65.0,40.8"
          fill="none"
          stroke="#34D399"
          strokeWidth={7.7}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <Polyline
          points="37.2,51.3 46.9,61.4 65.0,40.8"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth={3.3}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </View>
  );
}

const createStyles = (Palette: ThemePalette) => StyleSheet.create({
  card: {
    backgroundColor: Palette.surface,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Palette.border,
    ...CardShadow,
  },
  padded: { padding: Spacing.lg },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: 4,
    borderRadius: Radii.pill,
    borderWidth: 1,
    gap: 5,
  },
  dot: { width: 6, height: 6, borderRadius: 3 },
  badgeLabel: { fontSize: 11, fontWeight: '700', letterSpacing: 0.2 },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: Spacing.xl,
    marginBottom: Spacing.sm,
  },
  sectionHeaderTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: Palette.textPrimary,
    letterSpacing: -0.2,
  },
  sectionHeaderAction: {
    fontSize: 13,
    fontWeight: '700',
    color: Palette.primaryAccent,
  },
  statCard: {
    flex: 1,
    minWidth: '47%',
    backgroundColor: Palette.surface,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Palette.border,
    padding: Spacing.lg,
    ...CardShadow,
  },
  pressed: { opacity: 0.85, transform: [{ scale: 0.99 }] },
  statTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.sm,
  },
  statIconWrap: {
    width: 38,
    height: 38,
    borderRadius: Radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statValue: { fontSize: 25, fontWeight: '800', color: Palette.textPrimary, marginBottom: 2, letterSpacing: -0.5 },
  statLabel: { fontSize: 12, fontWeight: '600', color: Palette.textSecondary },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.xxxl,
    paddingHorizontal: Spacing.xl,
    backgroundColor: Palette.surface,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Palette.border,
    ...CardShadow,
  },
  emptyHalo: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: `${Palette.primaryLight}88`,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.md,
  },
  emptyIconCircle: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: Palette.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: Palette.textPrimary,
    textAlign: 'center',
    marginBottom: 6,
  },
  emptySubtitle: {
    fontSize: 14,
    color: Palette.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: Spacing.lg,
  },
  emptyBtn: { borderRadius: Radii.md },
  errorContainer: {
    backgroundColor: Palette.dangerBg,
    borderRadius: Radii.md,
    padding: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.md,
  },
  errorRow: { flexDirection: 'row', alignItems: 'center', flex: 1, gap: 8 },
  errorText: { color: Palette.danger, fontSize: 13, fontWeight: '500', flex: 1 },
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radii.md,
    marginBottom: Spacing.md,
  },
  offlineLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
  offlineText: { fontSize: 12, fontWeight: '700', flex: 1 },
  offlineLink: { fontSize: 12, fontWeight: '800', textDecorationLine: 'underline' },
  formFlex: { flex: 1, backgroundColor: Palette.background },
  formContainer: { flex: 1, backgroundColor: Palette.background },
  formContent: { padding: Spacing.lg, paddingBottom: Spacing.xxxl },
  formInput: { marginBottom: Spacing.md, backgroundColor: Palette.surface },
  formOutline: { borderRadius: Radii.md },
  skelBar: { borderRadius: Radii.sm, backgroundColor: Palette.border, opacity: 0.7 },
  chartBarWrap: { borderRadius: Radii.sm, overflow: 'hidden', backgroundColor: Palette.surfaceMuted, marginBottom: Spacing.md },
  chartEmpty: { height: 14, borderRadius: Radii.sm, backgroundColor: Palette.border, marginBottom: Spacing.md },
  chartLegendRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  chartLegendLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  chartSwatch: { width: 10, height: 10, borderRadius: 3 },
  chartLegendLabel: { fontSize: 13, color: Palette.textSecondary, fontWeight: '500' },
  chartLegendVal: { fontSize: 13, color: Palette.textPrimary, fontWeight: '700' },
});
