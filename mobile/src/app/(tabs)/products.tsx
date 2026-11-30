import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Searchbar } from 'react-native-paper';
import {
  AppCard,
  AuthImage,
  EmptyState,
  ErrorBanner,
  LoadingSkeleton,
  OfflineBanner,
  StatusBadge,
  getCategoryIcon,
} from '../../components/ui/Common';
import { useAuth } from '../../context/AuthContext';
import { useOffline } from '../../context/OfflineContext';
import { useAppTheme, useThemedStyles } from '../../context/ThemeContext';
import { extractErrorMessage, productsApi } from '../../services/api';
import { loadCachedSlice, saveCachedSlice } from '../../services/storage';
import { CardShadow, Radii, Spacing, ThemePalette } from '../../theme/tokens';
import { PRODUCT_CATEGORIES, Product } from '../../types';
import { formatCurrency, formatReadableDate } from '../../utils/dateUtils';

const STATUS_FILTERS = ['All', 'Active', 'Expiring Soon', 'Expired'] as const;
const SORT_OPTIONS = [
  { key: 'purchaseDate_desc', label: 'Newest' },
  { key: 'purchaseDate_asc', label: 'Oldest' },
  { key: 'expiry_asc', label: 'Expiring Soonest' },
] as const;

function getStatusAccent(status: string, colors: ThemePalette): string {
  if (status === 'Active') return colors.success;
  if (status === 'Expiring Soon') return colors.warning;
  if (status === 'Expired') return colors.danger;
  return colors.primaryAccent;
}

export default function ProductsScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ status?: string }>();
  const { user } = useAuth();
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const userId = user?.id;
  const { isOnline } = useOffline();

  const [products, setProducts] = useState<Product[]>([]);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string>('All');
  const [statusOverride, setStatusOverride] = useState<string | null>(null);
  const status = statusOverride ?? params.status ?? 'All';
  const setStatus = setStatusOverride;
  const [includeShared, setIncludeShared] = useState(true);
  const [sort, setSort] = useState<string>('purchaseDate_desc');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filterCachedProducts = useCallback(
    (cached: Product[]) => {
      const q = search.trim().toLowerCase();
      return cached
        .filter((p) => {
          if (category !== 'All' && p.category !== category) return false;
          if (status !== 'All' && p.warrantyMetrics.warrantyStatus !== status) return false;
          if (q) {
            const hay = [
              p.productName,
              p.brand,
              p.modelNumber,
              p.serialNumber,
              p.sellerName,
              p.invoiceNumber,
            ]
              .join(' ')
              .toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        })
        .sort((a, b) => {
          if (sort === 'purchaseDate_asc') {
            return a.purchaseDate.localeCompare(b.purchaseDate);
          }
          if (sort === 'expiry_asc') {
            return a.warrantyMetrics.daysUntilExpiry - b.warrantyMetrics.daysUntilExpiry;
          }
          return b.purchaseDate.localeCompare(a.purchaseDate);
        });
    },
    [category, search, sort, status]
  );

  const fetchProducts = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);

      try {
        setError(null);
        if (!isOnline && userId) {
          const cached = await loadCachedSlice<Product[]>(userId, 'products');
          if (cached) {
            setProducts(filterCachedProducts(cached));
            return;
          }
        }
        const list = await productsApi.list({
          search: search.trim() || undefined,
          category: category !== 'All' ? category : undefined,
          status: status !== 'All' ? status : undefined,
          includeShared: includeShared || undefined,
          sort,
        });
        setProducts(list);
        if (userId && !search && category === 'All' && status === 'All') {
          await saveCachedSlice(userId, 'products', list);
        }
      } catch (err) {
        if (userId) {
          const cached = await loadCachedSlice<Product[]>(userId, 'products');
          if (cached) {
            setProducts(filterCachedProducts(cached));
            return;
          }
        }
        setError(extractErrorMessage(err));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [category, filterCachedProducts, includeShared, isOnline, search, sort, status, userId]
  );

  useFocusEffect(
    useCallback(() => {
      void fetchProducts(false);
    }, [fetchProducts])
  );

  const hasFilters = Boolean(search.trim()) || category !== 'All' || status !== 'All';

  return (
    <View style={styles.container}>
      <View style={styles.topSection}>
        <View style={{ paddingHorizontal: Spacing.lg }}>
          <OfflineBanner />
        </View>
        <View style={styles.searchRow}>
          <Searchbar
            placeholder="Search name, brand, serial..."
            value={search}
            onChangeText={setSearch}
            style={styles.searchBar}
            inputStyle={styles.searchInput}
            elevation={0}
          />
          <Pressable
            onPress={() => router.push('/products/form')}
            style={({ pressed }) => [styles.addBtn, pressed && styles.pressed]}
            accessibilityLabel="Add new product"
          >
            <MaterialCommunityIcons name="plus" size={24} color="#FFFFFF" />
          </Pressable>
        </View>

        {/* Status pills */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {STATUS_FILTERS.map((st) => {
            const active = status === st;
            return (
              <Pressable
                key={st}
                onPress={() => setStatus(st)}
                style={[styles.statusPill, active && styles.statusPillActive]}
              >
                <Text style={[styles.statusPillText, active && styles.statusPillTextActive]}>
                  {st}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Categories + Sort + Family toggle */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.metaFilterRow}
        >
          {SORT_OPTIONS.map((opt) => (
            <Pressable
              key={opt.key}
              onPress={() => setSort(opt.key)}
              style={[styles.compactPill, sort === opt.key && styles.compactPillActive]}
            >
              <MaterialCommunityIcons
                name="sort-variant"
                size={13}
                color={sort === opt.key ? '#FFFFFF' : colors.textSecondary}
              />
              <Text style={[styles.compactPillText, sort === opt.key && styles.compactPillTextActive]}>
                {opt.label}
              </Text>
            </Pressable>
          ))}
          <Pressable
            onPress={() => setIncludeShared((p) => !p)}
            style={[styles.compactPill, includeShared && styles.compactPillActive]}
          >
            <MaterialCommunityIcons
              name="account-group-outline"
              size={13}
              color={includeShared ? '#FFFFFF' : colors.textSecondary}
            />
            <Text style={[styles.compactPillText, includeShared && styles.compactPillTextActive]}>
              Family
            </Text>
          </Pressable>
          <View style={styles.filterDivider} />
          {['All', ...PRODUCT_CATEGORIES].map((cat) => (
            <Pressable
              key={cat}
              onPress={() => setCategory(cat)}
              style={[styles.compactPill, category === cat && styles.categoryPillActive]}
            >
              <Text
                style={[
                  styles.compactPillText,
                  category === cat && styles.categoryPillTextActive,
                ]}
              >
                {cat === 'All' ? 'All Categories' : cat}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      {error ? (
        <View style={styles.errorWrap}>
          <ErrorBanner message={error} onRetry={() => void fetchProducts(false)} />
        </View>
      ) : null}

      {loading && products.length === 0 ? (
        <View style={{ padding: Spacing.lg }}>
          <LoadingSkeleton cards={3} />
        </View>
      ) : (
        <FlatList
          data={products}
          keyExtractor={(item) => item.id}
          initialNumToRender={10}
          maxToRenderPerBatch={10}
          windowSize={7}
          removeClippedSubviews
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void fetchProducts(true)}
              tintColor={colors.primary}
            />
          }
          ListHeaderComponent={
            products.length > 0 ? (
              <View style={styles.resultBar}>
                <Text style={styles.resultCountText}>
                  {products.length} {products.length === 1 ? 'asset' : 'assets'}
                </Text>
                {hasFilters ? (
                  <Pressable
                    onPress={() => {
                      setSearch('');
                      setCategory('All');
                      setStatus('All');
                    }}
                  >
                    <Text style={styles.resetFiltersText}>Clear filters</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : undefined
          }
          ListEmptyComponent={
            <EmptyState
              icon="devices"
              title="No matching products"
              subtitle={
                hasFilters
                  ? 'Try clearing your search or filters.'
                  : 'Add your first product manually or by scanning a purchase invoice.'
              }
              actionLabel={hasFilters ? 'Reset Filters' : 'Add Product'}
              onAction={() => {
                if (hasFilters) {
                  setSearch('');
                  setCategory('All');
                  setStatus('All');
                } else {
                  router.push('/products/form');
                }
              }}
            />
          }
          renderItem={({ item }) => {
            const accent = getStatusAccent(item.warrantyMetrics.warrantyStatus, colors);
            const score = item.claimReadiness.score;
            const scoreBg =
              score >= 80
                ? colors.successBg
                : score >= 50
                  ? colors.warningBg
                  : colors.surfaceMuted;
            const scoreFg =
              score >= 80
                ? colors.success
                : score >= 50
                  ? colors.warning
                  : colors.textSecondary;
            const pct = Math.max(0, Math.min(100, item.warrantyMetrics.progressPercent));

            return (
              <Pressable
                onPress={() => router.push(`/products/${item.id}`)}
                style={({ pressed }) => pressed && styles.pressed}
              >
                <AppCard noPadding style={styles.productCard}>
                  <View style={styles.cardInner}>
                    <View style={[styles.statusStrip, { backgroundColor: accent }]} />
                    <View style={styles.cardBody}>
                      <View style={styles.cardTop}>
                        {item.productImageUrl ? (
                          <AuthImage uri={item.productImageUrl} style={styles.thumb} />
                        ) : (
                          <View style={styles.thumbPlaceholder}>
                            <MaterialCommunityIcons
                              name={getCategoryIcon(item.category)}
                              size={25}
                              color={colors.primary}
                            />
                          </View>
                        )}

                        <View style={styles.cardMain}>
                          <View style={styles.cardTitleRow}>
                            <Text style={styles.productName} numberOfLines={1}>
                              {item.productName}
                            </Text>
                            <StatusBadge status={item.warrantyMetrics.warrantyStatus} />
                          </View>
                          <Text style={styles.brandLine} numberOfLines={1}>
                            {item.brand} • {item.category}
                            {item.isOwner === false ? ' • Shared' : ''}
                          </Text>
                          <View style={styles.metaRow}>
                            <Text style={styles.metaText}>
                              Bought {formatReadableDate(item.purchaseDate)}
                            </Text>
                            <Text style={styles.priceText}>
                              {formatCurrency(item.purchasePrice, item.currency, user?.privacyHideAmounts)}
                            </Text>
                          </View>
                        </View>
                      </View>

                      <View style={styles.progressTrack}>
                        <View
                          style={[
                            styles.progressFill,
                            { width: `${pct}%`, backgroundColor: accent },
                          ]}
                        />
                      </View>

                      <View style={styles.cardBottom}>
                        <Text style={styles.expiryText}>
                          Expires {formatReadableDate(item.warrantyEndDate)} (
                          {item.warrantyMetrics.remainingDays}d left)
                        </Text>
                        <View style={[styles.readinessPill, { backgroundColor: scoreBg }]}>
                          <Text style={[styles.readinessText, { color: scoreFg }]}>
                            Claim {score}%
                          </Text>
                        </View>
                      </View>
                    </View>
                  </View>
                </AppCard>
              </Pressable>
            );
          }}
        />
      )}
    </View>
  );
}

const createStyles = (Palette: ThemePalette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: Palette.background },
  pressed: { opacity: 0.88, transform: [{ scale: 0.99 }] },
  topSection: {
    backgroundColor: Palette.surface,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Palette.border,
    ...CardShadow,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    gap: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  searchBar: {
    flex: 1,
    backgroundColor: Palette.background,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Palette.border,
    height: 46,
  },
  searchInput: { fontSize: 14, minHeight: 0 },
  addBtn: {
    width: 46,
    height: 46,
    borderRadius: Radii.md,
    backgroundColor: Palette.buttonBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterRow: {
    paddingHorizontal: Spacing.lg,
    paddingVertical: 4,
    gap: 8,
  },
  statusPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: Radii.pill,
    backgroundColor: Palette.background,
    borderWidth: 1,
    borderColor: Palette.border,
  },
  statusPillActive: {
    backgroundColor: Palette.buttonBg,
    borderColor: Palette.buttonBg,
  },
  statusPillText: { fontSize: 12, fontWeight: '700', color: Palette.textSecondary },
  statusPillTextActive: { color: '#FFFFFF' },
  metaFilterRow: {
    paddingHorizontal: Spacing.lg,
    paddingTop: 6,
    paddingBottom: 2,
    alignItems: 'center',
    gap: 7,
  },
  compactPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radii.pill,
    borderWidth: 1,
    borderColor: Palette.border,
    backgroundColor: Palette.surface,
  },
  compactPillActive: {
    backgroundColor: Palette.buttonBg,
    borderColor: Palette.buttonBg,
  },
  compactPillText: { fontSize: 11, fontWeight: '600', color: Palette.textSecondary },
  compactPillTextActive: { color: '#FFFFFF' },
  categoryPillActive: {
    backgroundColor: Palette.primaryLight,
    borderColor: Palette.primaryAccent,
  },
  categoryPillTextActive: { color: Palette.primary, fontWeight: '700' },
  filterDivider: { width: 1, height: 16, backgroundColor: Palette.border, marginHorizontal: 2 },
  errorWrap: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.md },
  listContent: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.xxxl },
  resultBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 2,
  },
  resultCountText: { fontSize: 12, fontWeight: '700', color: Palette.textMuted, textTransform: 'uppercase' },
  resetFiltersText: { fontSize: 12, fontWeight: '700', color: Palette.primaryAccent },
  productCard: { overflow: 'hidden', marginBottom: 2 },
  cardInner: { flexDirection: 'row' },
  statusStrip: { width: 4 },
  cardBody: { flex: 1, padding: Spacing.lg },
  cardTop: { flexDirection: 'row', gap: Spacing.md },
  thumb: {
    width: 56,
    height: 56,
    borderRadius: Radii.md,
    backgroundColor: Palette.surfaceMuted,
  },
  thumbPlaceholder: {
    width: 56,
    height: 56,
    borderRadius: Radii.md,
    backgroundColor: Palette.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardMain: { flex: 1 },
  cardTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  productName: { fontSize: 16, fontWeight: '800', color: Palette.textPrimary, flex: 1 },
  brandLine: { fontSize: 13, color: Palette.textSecondary, marginTop: 2, marginBottom: 6 },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  metaText: { fontSize: 12, color: Palette.textMuted },
  priceText: { fontSize: 13, fontWeight: '800', color: Palette.primary },
  progressTrack: {
    height: 4,
    borderRadius: 99,
    backgroundColor: Palette.surfaceMuted,
    marginTop: Spacing.md,
    overflow: 'hidden',
  },
  progressFill: { height: 4, borderRadius: 99 },
  cardBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: Spacing.sm,
  },
  expiryText: { fontSize: 12, fontWeight: '600', color: Palette.textSecondary },
  readinessPill: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: Radii.pill },
  readinessText: { fontSize: 11, fontWeight: '700' },
});
