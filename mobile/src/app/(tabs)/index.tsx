import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  AppCard,
  EmptyState,
  ErrorBanner,
  LoadingSkeleton,
  OfflineBanner,
  SectionHeader,
  StatCard,
  StatusBadge,
} from '../../components/ui/Common';
import { useAuth } from '../../context/AuthContext';
import { useOffline } from '../../context/OfflineContext';
import { useAppTheme, useThemedStyles } from '../../context/ThemeContext';
import {
  amcApi,
  dashboardApi,
  documentsApi,
  extractErrorMessage,
  maintenanceApi,
  productsApi,
} from '../../services/api';
import { syncWarrantyNotifications } from '../../services/notifications';
import {
  loadCachedSlice,
  saveCachedSlice,
  setLastSyncedTimestamp,
} from '../../services/storage';
import { CardShadow, HeroShadow, Radii, Spacing, ThemePalette } from '../../theme/tokens';
import { DashboardData } from '../../types';
import { formatCurrency, formatReadableDate } from '../../utils/dateUtils';

export default function DashboardScreen() {
  const router = useRouter();
  const { user, notificationPreferences } = useAuth();
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const userId = user?.id;
  const { isOnline } = useOffline();
  const [data, setData] = useState<DashboardData | null>(null);
  const hasDataRef = useRef(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else if (!hasDataRef.current) setLoading(true);

      try {
        setError(null);
        if (!isOnline && userId) {
          const cached = await loadCachedSlice<DashboardData>(userId, 'dashboard');
          if (cached) {
            hasDataRef.current = true;
            setData(cached);
            return;
          }
        }

        const [statsData, allProducts, amcs, maintenances, docs] = await Promise.all([
          dashboardApi.getStats(),
          productsApi.list({ sort: 'expiry_asc' }),
          amcApi.list(),
          maintenanceApi.list(),
          documentsApi.list(),
        ]);

        hasDataRef.current = true;
        setData(statsData);
        if (userId) {
          await Promise.all([
            saveCachedSlice(userId, 'dashboard', statsData),
            saveCachedSlice(userId, 'products', allProducts),
            saveCachedSlice(userId, 'amcs', amcs),
            saveCachedSlice(userId, 'maintenances', maintenances),
            saveCachedSlice(userId, 'documents', docs),
            setLastSyncedTimestamp(userId),
          ]);
        }

        await syncWarrantyNotifications(allProducts, notificationPreferences, {
          amcs,
          maintenances,
        });
      } catch (err) {
        if (userId) {
          const cached = await loadCachedSlice<DashboardData>(userId, 'dashboard');
          if (cached) {
            hasDataRef.current = true;
            setData(cached);
            setError(null);
            return;
          }
        }
        setError(extractErrorMessage(err));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [isOnline, notificationPreferences, userId]
  );

  useFocusEffect(
    useCallback(() => {
      void loadDashboard(false);
    }, [loadDashboard])
  );

  const stats = data?.stats ?? {
    totalProducts: 0,
    activeWarranties: 0,
    expiringSoon: 0,
    expiredWarranties: 0,
    totalDocuments: 0,
    totalRepairs: 0,
    activeAmcContracts: 0,
    pendingClaims: 0,
    upcomingMaintenance: 0,
  };

  const warrantyAlerts = data?.warrantyAlerts || [];
  const maintenanceAlerts = data?.maintenanceAlerts || [];
  const upcomingEvents = data?.upcomingEvents || [];
  const recentActivity = data?.recentProductActivity || [];
  const alertCount = warrantyAlerts.length + maintenanceAlerts.length;

  const coveredCount = stats.activeWarranties + stats.expiringSoon;
  const coveragePct =
    stats.totalProducts > 0 ? Math.round((coveredCount / stats.totalProducts) * 100) : 0;

  const totalSpend =
    (stats.totalRepairExpenses || 0) +
    (stats.totalMaintenanceExpenses || 0) +
    (stats.totalAmcExpenses || 0);
  const maxCategoryValue = Math.max(
    1,
    ...(data?.categoryDistribution || []).map((c) => c.totalValue || c.count || 0)
  );

  const quickActions = [
    { icon: 'plus-circle-outline' as const, label: 'Add Asset', route: '/products/form', color: colors.primary, bg: colors.primaryLight },
    { icon: 'line-scan' as const, label: 'Scan / QR', route: '/(tabs)/scan', color: colors.info, bg: colors.infoBg },
    { icon: 'calendar-month-outline' as const, label: 'Calendar', route: '/calendar', color: colors.emerald, bg: colors.emeraldBg },
    { icon: 'file-certificate-outline' as const, label: 'AMC Plans', route: '/amc', color: colors.success, bg: colors.successBg },
    { icon: 'tools' as const, label: 'Service', route: '/maintenance', color: colors.warning, bg: colors.warningBg },
    { icon: 'clipboard-check-outline' as const, label: 'Claims', route: '/claims', color: '#8B5CF6', bg: colors.infoBg },
    { icon: 'account-group-outline' as const, label: 'Family', route: '/family', color: '#EC4899', bg: colors.dangerBg },
    { icon: 'wrench-outline' as const, label: 'Log Repair', route: '/repairs/form', color: colors.danger, bg: colors.dangerBg },
  ];

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void loadDashboard(true)}
          tintColor={colors.primary}
        />
      }
    >
      <OfflineBanner />

      <View style={styles.greetingRow}>
        <View style={styles.greetingTextWrap}>
          <Text style={styles.greetingSub}>Welcome back, {user?.name?.split(' ')[0] || 'there'}</Text>
          <Text style={styles.greetingTitle}>Coverage &amp; Asset Hub</Text>
        </View>
        <View style={styles.headerActions}>
          <Pressable
            onPress={() => router.push('/calendar')}
            style={({ pressed }) => [styles.iconActionBtn, pressed && styles.pressed]}
            accessibilityLabel="Warranty and Service Calendar"
          >
            <MaterialCommunityIcons name="calendar-month-outline" size={21} color={colors.primary} />
          </Pressable>
          <Pressable
            onPress={() => router.push('/notifications')}
            style={({ pressed }) => [styles.iconActionBtn, pressed && styles.pressed]}
            accessibilityLabel="Notifications and reminder settings"
          >
            <MaterialCommunityIcons name="bell-outline" size={21} color={colors.primary} />
            {stats.expiringSoon + maintenanceAlerts.length > 0 ? (
              <View style={styles.bellDot} />
            ) : null}
          </Pressable>
        </View>
      </View>

      {error ? <ErrorBanner message={error} onRetry={() => void loadDashboard(false)} /> : null}

      {loading && !data ? (
        <LoadingSkeleton cards={4} />
      ) : (
        <>
          {/* Executive Navy Coverage Hero Card */}
          <View style={styles.heroCard}>
            <View style={styles.heroDecorCircleLg} />
            <View style={styles.heroDecorCircleSm} />

            <View style={styles.heroTopRow}>
              <View>
                <Text style={styles.heroEyebrow}>PORTFOLIO COVERAGE</Text>
                <View style={styles.heroHeadlineRow}>
                  <Text style={styles.heroValue}>{stats.totalProducts}</Text>
                  <Text style={styles.heroUnit}>
                    {stats.totalProducts === 1 ? 'Tracked Asset' : 'Tracked Assets'}
                  </Text>
                </View>
              </View>
              <View style={styles.heroPctBadge}>
                <MaterialCommunityIcons name="shield-check" size={14} color="#34D399" />
                <Text style={styles.heroPctText}>{coveragePct}% Covered</Text>
              </View>
            </View>

            <View style={styles.heroBarTrack}>
              <View style={[styles.heroBarFill, { width: `${coveragePct}%` }]} />
            </View>

            <View style={styles.heroPillGrid}>
              <Pressable
                onPress={() =>
                  router.push({ pathname: '/(tabs)/products', params: { status: 'Active' } })
                }
                style={({ pressed }) => [styles.heroStatusPill, pressed && styles.pressed]}
              >
                <View style={[styles.heroDot, { backgroundColor: '#34D399' }]} />
                <Text style={styles.heroStatusCount}>{stats.activeWarranties}</Text>
                <Text style={styles.heroStatusLabel}>Active</Text>
              </Pressable>

              <Pressable
                onPress={() =>
                  router.push({ pathname: '/(tabs)/products', params: { status: 'Expiring Soon' } })
                }
                style={({ pressed }) => [styles.heroStatusPill, pressed && styles.pressed]}
              >
                <View style={[styles.heroDot, { backgroundColor: '#FBBF24' }]} />
                <Text style={styles.heroStatusCount}>{stats.expiringSoon}</Text>
                <Text style={styles.heroStatusLabel}>Expiring</Text>
              </Pressable>

              <Pressable
                onPress={() =>
                  router.push({ pathname: '/(tabs)/products', params: { status: 'Expired' } })
                }
                style={({ pressed }) => [styles.heroStatusPill, pressed && styles.pressed]}
              >
                <View style={[styles.heroDot, { backgroundColor: '#F87171' }]} />
                <Text style={styles.heroStatusCount}>{stats.expiredWarranties}</Text>
                <Text style={styles.heroStatusLabel}>Expired</Text>
              </Pressable>
            </View>

            <View style={styles.heroActionRow}>
              <Pressable
                onPress={() => router.push('/products/form')}
                style={({ pressed }) => [styles.heroPrimaryBtn, pressed && styles.pressed]}
              >
                <MaterialCommunityIcons name="plus" size={18} color="#0F295C" />
                <Text style={styles.heroPrimaryBtnText}>Add Product</Text>
              </Pressable>
              <Pressable
                onPress={() => router.push('/(tabs)/scan')}
                style={({ pressed }) => [styles.heroGhostBtn, pressed && styles.pressed]}
              >
                <MaterialCommunityIcons name="line-scan" size={17} color="#FFFFFF" />
                <Text style={styles.heroGhostBtnText}>Scan Invoice</Text>
              </Pressable>
            </View>
          </View>

          {/* Balanced 2x2 Lifecycle Metrics */}
          <View style={styles.statsGrid}>
            <StatCard
              label="Active AMC"
              value={stats.activeAmcContracts}
              icon="file-certificate-outline"
              accentColor={colors.emerald}
              accentBg={colors.emeraldBg}
              onPress={() => router.push('/amc')}
            />
            <StatCard
              label="Pending Claims"
              value={stats.pendingClaims}
              icon="clipboard-check-outline"
              accentColor={colors.info}
              accentBg={colors.infoBg}
              onPress={() => router.push('/claims')}
            />
            <StatCard
              label="Upcoming Service"
              value={stats.upcomingMaintenance}
              icon="calendar-clock"
              accentColor={colors.warning}
              accentBg={colors.warningBg}
              onPress={() => router.push('/maintenance')}
            />
            <StatCard
              label="Vault Documents"
              value={stats.totalDocuments}
              icon="folder-lock-outline"
              accentColor={colors.primary}
              accentBg={colors.primaryLight}
              onPress={() => router.push('/(tabs)/vault')}
            />
          </View>

          {/* 4-Column Quick Action Dock */}
          <SectionHeader title="Quick Workspace" />
          <AppCard style={styles.dockCard}>
            <View style={styles.dockGrid}>
              {quickActions.map((item) => (
                <Pressable
                  key={item.label}
                  onPress={() => router.push(item.route as never)}
                  style={({ pressed }) => [styles.dockItem, pressed && styles.pressed]}
                >
                  <View style={[styles.dockIconWrap, { backgroundColor: item.bg }]}>
                    <MaterialCommunityIcons name={item.icon} size={22} color={item.color} />
                  </View>
                  <Text style={styles.dockLabel} numberOfLines={1}>
                    {item.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          </AppCard>

          {/* Ownership Expenses & Category Breakdown */}
          <SectionHeader title="Ownership Spend" />
          <AppCard style={styles.expenseCard}>
            <View style={styles.spendTopRow}>
              <View>
                <Text style={styles.spendSubLabel}>Total Post-Purchase Spend</Text>
                <Text style={styles.spendGrandVal}>
                  {formatCurrency(totalSpend, 'USD', user?.privacyHideAmounts)}
                </Text>
              </View>
              <View style={styles.spendCountPill}>
                <MaterialCommunityIcons name="wrench-outline" size={14} color={colors.primary} />
                <Text style={styles.spendCountText}>{stats.totalRepairs} repairs</Text>
              </View>
            </View>

            <View style={styles.expenseRow}>
              <View style={styles.expenseCell}>
                <Text style={styles.expenseLabel}>Repairs</Text>
                <Text style={styles.expenseVal}>
                  {formatCurrency(stats.totalRepairExpenses || 0, 'USD', user?.privacyHideAmounts)}
                </Text>
              </View>
              <View style={styles.expenseCell}>
                <Text style={styles.expenseLabel}>Maintenance</Text>
                <Text style={styles.expenseVal}>
                  {formatCurrency(
                    stats.totalMaintenanceExpenses || 0,
                    'USD',
                    user?.privacyHideAmounts
                  )}
                </Text>
              </View>
              <View style={styles.expenseCell}>
                <Text style={styles.expenseLabel}>AMC Plans</Text>
                <Text style={styles.expenseVal}>
                  {formatCurrency(stats.totalAmcExpenses || 0, 'USD', user?.privacyHideAmounts)}
                </Text>
              </View>
            </View>

            {data?.categoryDistribution && data.categoryDistribution.length > 0 ? (
              <View style={styles.catDistWrap}>
                <Text style={styles.catDistTitle}>Top Asset Categories</Text>
                {data.categoryDistribution.slice(0, 4).map((item) => {
                  const pct = Math.max(
                    8,
                    Math.min(100, Math.round(((item.totalValue || item.count) / maxCategoryValue) * 100))
                  );
                  return (
                    <View key={item.category} style={styles.catDistItem}>
                      <View style={styles.catDistRow}>
                        <Text style={styles.catDistName} numberOfLines={1}>
                          {item.category}
                        </Text>
                        <Text style={styles.catDistMeta}>
                          {item.count} {item.count === 1 ? 'item' : 'items'} •{' '}
                          {formatCurrency(item.totalValue, 'USD', user?.privacyHideAmounts)}
                        </Text>
                      </View>
                      <View style={styles.catBarTrack}>
                        <View style={[styles.catBarFill, { width: `${pct}%` }]} />
                      </View>
                    </View>
                  );
                })}
              </View>
            ) : null}
          </AppCard>

          {/* Active Alerts */}
          {alertCount > 0 ? (
            <>
              <SectionHeader title={`Action Required (${alertCount})`} />
              <AppCard noPadding style={styles.listCard}>
                {[...warrantyAlerts, ...maintenanceAlerts].slice(0, 6).map((alert, idx, arr) => {
                  const high = alert.severity === 'high';
                  return (
                    <Pressable
                      key={alert.id}
                      onPress={() => router.push(`/products/${alert.productId}`)}
                      style={({ pressed }) => [
                        styles.listRow,
                        idx < arr.length - 1 && styles.listRowBorder,
                        pressed && styles.rowPressed,
                      ]}
                    >
                      <View
                        style={[
                          styles.rowIconBadge,
                          { backgroundColor: high ? colors.dangerBg : colors.warningBg },
                        ]}
                      >
                        <MaterialCommunityIcons
                          name={alert.id.startsWith('wa-') ? 'shield-alert-outline' : 'wrench-clock'}
                          size={20}
                          color={high ? colors.danger : colors.warning}
                        />
                      </View>
                      <View style={styles.listInfo}>
                        <Text style={styles.listTitle}>{alert.title}</Text>
                        <Text style={styles.listMeta}>{alert.message}</Text>
                      </View>
                      <MaterialCommunityIcons name="chevron-right" size={18} color={colors.textMuted} />
                    </Pressable>
                  );
                })}
              </AppCard>
            </>
          ) : null}

          {/* Upcoming Events */}
          <SectionHeader
            title="Upcoming Milestones"
            actionLabel="Open Calendar"
            onAction={() => router.push('/calendar')}
          />
          {upcomingEvents.length > 0 ? (
            <AppCard noPadding style={styles.listCard}>
              {upcomingEvents.map((ev, idx) => (
                <Pressable
                  key={ev.id}
                  onPress={() => router.push(`/products/${ev.productId}`)}
                  style={({ pressed }) => [
                    styles.listRow,
                    idx < upcomingEvents.length - 1 && styles.listRowBorder,
                    pressed && styles.rowPressed,
                  ]}
                >
                  <View style={[styles.rowIconBadge, { backgroundColor: colors.primaryLight }]}>
                    <MaterialCommunityIcons
                      name={
                        ev.type === 'maintenance'
                          ? 'tools'
                          : ev.type === 'amc_expiry'
                            ? 'file-certificate-outline'
                            : 'shield-check-outline'
                      }
                      size={19}
                      color={colors.primary}
                    />
                  </View>
                  <View style={styles.listInfo}>
                    <Text style={styles.listTitle}>{ev.title}</Text>
                    <Text style={styles.listMeta}>{formatReadableDate(ev.date)}</Text>
                  </View>
                  <StatusBadge
                    status={
                      ev.type === 'maintenance'
                        ? 'Maintenance'
                        : ev.type === 'amc_expiry'
                          ? 'AMC'
                          : 'Warranty'
                    }
                  />
                </Pressable>
              ))}
            </AppCard>
          ) : (
            <EmptyState
              icon="calendar-check-outline"
              title="No upcoming milestones"
              subtitle="Add a product, AMC plan, or service schedule to track key warranty deadlines."
            />
          )}

          {/* Recent Product Activity */}
          {recentActivity.length > 0 ? (
            <>
              <SectionHeader title="Recent Timeline Activity" />
              <AppCard noPadding style={styles.listCard}>
                {recentActivity.slice(0, 5).map((ev, idx, arr) => (
                  <Pressable
                    key={ev._id}
                    onPress={() =>
                      ev.productId?._id ? router.push(`/products/${ev.productId._id}`) : undefined
                    }
                    style={({ pressed }) => [
                      styles.listRow,
                      idx < arr.length - 1 && styles.listRowBorder,
                      pressed && styles.rowPressed,
                    ]}
                  >
                    <View style={[styles.rowIconBadge, { backgroundColor: colors.surfaceMuted }]}>
                      <MaterialCommunityIcons name="history" size={19} color={colors.primaryAccent} />
                    </View>
                    <View style={styles.listInfo}>
                      <Text style={styles.listTitle}>{ev.title}</Text>
                      <Text style={styles.listMeta}>
                        {ev.productId ? `${ev.productId.brand} ${ev.productId.productName} • ` : ''}
                        {formatReadableDate(ev.eventDate)}
                      </Text>
                    </View>
                    <MaterialCommunityIcons name="chevron-right" size={18} color={colors.textMuted} />
                  </Pressable>
                ))}
              </AppCard>
            </>
          ) : null}

          {/* Recent Repairs */}
          <SectionHeader
            title="Recent Repairs"
            actionLabel="+ Log Repair"
            onAction={() => router.push('/repairs/form')}
          />
          {data && data.recentlyRepairedProducts.length > 0 ? (
            <AppCard noPadding style={styles.listCard}>
              {data.recentlyRepairedProducts.map((repair, idx) => {
                const prod = typeof repair.productId === 'object' ? repair.productId : null;
                const targetProductId =
                  typeof repair.productId === 'string'
                    ? repair.productId
                    : repair.productId?._id;
                return (
                  <Pressable
                    key={repair._id}
                    onPress={() =>
                      targetProductId ? router.push(`/products/${targetProductId}`) : undefined
                    }
                    style={({ pressed }) => [
                      styles.listRow,
                      idx < data.recentlyRepairedProducts.length - 1 && styles.listRowBorder,
                      pressed && styles.rowPressed,
                    ]}
                  >
                    <View style={[styles.rowIconBadge, { backgroundColor: colors.infoBg }]}>
                      <MaterialCommunityIcons name="wrench-outline" size={19} color={colors.info} />
                    </View>
                    <View style={styles.listInfo}>
                      <Text style={styles.listTitle}>
                        {prod ? `${prod.brand} ${prod.productName}` : 'Product Repair'}
                      </Text>
                      <Text style={styles.listMeta} numberOfLines={1}>
                        {repair.problemDescription} • {repair.repairCenter}
                      </Text>
                      <Text style={styles.listMeta}>
                        {formatReadableDate(repair.repairDate)} •{' '}
                        {formatCurrency(repair.repairCost, 'USD', user?.privacyHideAmounts)}
                      </Text>
                    </View>
                    <StatusBadge status={repair.repairStatus} />
                  </Pressable>
                );
              })}
            </AppCard>
          ) : (
            <EmptyState
              icon="wrench-outline"
              title="No repair history yet"
              subtitle="Log repair center visits, costs, and service invoices whenever an asset is serviced."
            />
          )}
        </>
      )}
    </ScrollView>
  );
}

const createStyles = (Palette: ThemePalette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: Palette.background },
  content: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.md, paddingBottom: Spacing.xxxl },
  greetingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
    marginBottom: Spacing.md,
  },
  greetingTextWrap: { flex: 1 },
  greetingSub: { fontSize: 13, color: Palette.textSecondary, fontWeight: '600' },
  greetingTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: Palette.textPrimary,
    marginTop: 2,
    letterSpacing: -0.4,
  },
  headerActions: { flexDirection: 'row', gap: Spacing.sm },
  iconActionBtn: {
    width: 42,
    height: 42,
    borderRadius: Radii.pill,
    backgroundColor: Palette.surface,
    borderWidth: 1,
    borderColor: Palette.border,
    alignItems: 'center',
    justifyContent: 'center',
    ...CardShadow,
  },
  bellDot: {
    position: 'absolute',
    top: 9,
    right: 10,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Palette.warning,
  },
  pressed: { opacity: 0.86, transform: [{ scale: 0.985 }] },
  rowPressed: { backgroundColor: Palette.surfaceMuted },

  /* Hero Card */
  heroCard: {
    backgroundColor: Palette.heroBg,
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: Palette.heroBorder,
    padding: Spacing.xl,
    marginBottom: Spacing.lg,
    overflow: 'hidden',
    ...HeroShadow,
  },
  heroDecorCircleLg: {
    position: 'absolute',
    width: 190,
    height: 190,
    borderRadius: 95,
    backgroundColor: 'rgba(59, 130, 246, 0.16)',
    top: -65,
    right: -45,
  },
  heroDecorCircleSm: {
    position: 'absolute',
    width: 110,
    height: 110,
    borderRadius: 55,
    backgroundColor: 'rgba(52, 211, 153, 0.1)',
    bottom: -35,
    left: -25,
  },
  heroTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    color: '#93C5FD',
  },
  heroHeadlineRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
    marginTop: 4,
  },
  heroValue: {
    fontSize: 34,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -1,
  },
  heroUnit: {
    fontSize: 14,
    fontWeight: '600',
    color: '#DBEAFE',
  },
  heroPctBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radii.pill,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
  },
  heroPctText: { fontSize: 12, fontWeight: '700', color: '#FFFFFF' },
  heroBarTrack: {
    height: 6,
    borderRadius: 99,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    overflow: 'hidden',
    marginTop: Spacing.md,
    marginBottom: Spacing.lg,
  },
  heroBarFill: {
    height: 6,
    borderRadius: 99,
    backgroundColor: '#34D399',
  },
  heroPillGrid: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginBottom: Spacing.lg,
  },
  heroStatusPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderRadius: Radii.md,
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  heroDot: { width: 7, height: 7, borderRadius: 4 },
  heroStatusCount: { fontSize: 14, fontWeight: '800', color: '#FFFFFF' },
  heroStatusLabel: { fontSize: 11, fontWeight: '600', color: '#DBEAFE' },
  heroActionRow: { flexDirection: 'row', gap: Spacing.sm },
  heroPrimaryBtn: {
    flex: 1,
    height: 44,
    borderRadius: Radii.md,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  heroPrimaryBtnText: { fontSize: 14, fontWeight: '800', color: '#0F295C' },
  heroGhostBtn: {
    flex: 1,
    height: 44,
    borderRadius: Radii.md,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.25)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  heroGhostBtnText: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },

  /* KPI Grid & Dock */
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md },
  dockCard: { paddingVertical: Spacing.md, paddingHorizontal: Spacing.sm },
  dockGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  dockItem: {
    width: '25%',
    alignItems: 'center',
    paddingVertical: Spacing.sm,
    paddingHorizontal: 4,
  },
  dockIconWrap: {
    width: 44,
    height: 44,
    borderRadius: Radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  dockLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: Palette.textPrimary,
    textAlign: 'center',
  },

  /* Expenses */
  expenseCard: { marginBottom: Spacing.xs },
  spendTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  spendSubLabel: { fontSize: 12, fontWeight: '600', color: Palette.textSecondary },
  spendGrandVal: {
    fontSize: 22,
    fontWeight: '800',
    color: Palette.primary,
    marginTop: 2,
    letterSpacing: -0.4,
  },
  spendCountPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Palette.primaryLight,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radii.pill,
  },
  spendCountText: { fontSize: 12, fontWeight: '700', color: Palette.primary },
  expenseRow: { flexDirection: 'row', gap: Spacing.sm },
  expenseCell: {
    flex: 1,
    backgroundColor: Palette.surfaceMuted,
    padding: Spacing.sm + 2,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Palette.border,
  },
  expenseLabel: { fontSize: 11, color: Palette.textMuted, fontWeight: '600' },
  expenseVal: { fontSize: 14, fontWeight: '800', color: Palette.textPrimary, marginTop: 3 },
  catDistWrap: {
    marginTop: Spacing.lg,
    paddingTop: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: Palette.border,
    gap: 10,
  },
  catDistTitle: { fontSize: 12, fontWeight: '700', color: Palette.textSecondary },
  catDistItem: { gap: 4 },
  catDistRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  catDistName: { fontSize: 12, fontWeight: '700', color: Palette.textPrimary, flex: 1 },
  catDistMeta: { fontSize: 12, fontWeight: '600', color: Palette.textSecondary },
  catBarTrack: {
    height: 5,
    borderRadius: 99,
    backgroundColor: Palette.surfaceMuted,
    overflow: 'hidden',
  },
  catBarFill: {
    height: 5,
    borderRadius: 99,
    backgroundColor: Palette.primaryAccent,
  },

  /* List Cards */
  listCard: { overflow: 'hidden' },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  listRowBorder: { borderBottomWidth: 1, borderBottomColor: Palette.border },
  rowIconBadge: {
    width: 38,
    height: 38,
    borderRadius: Radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listInfo: { flex: 1 },
  listTitle: { fontSize: 14, fontWeight: '700', color: Palette.textPrimary, marginBottom: 2 },
  listMeta: { fontSize: 12, color: Palette.textSecondary },
});
