import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Alert, FlatList, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, } from 'react-native';
import { ActivityIndicator, Button, Chip, TextInput } from 'react-native-paper';
import { AppCard, EmptyState, ErrorBanner, OfflineBanner, StatusBadge, } from '../components/ui/Common';
import { DatePickerField } from '../components/ui/DatePickerField';
import { useAuth } from '../context/AuthContext';
import { useOffline } from '../context/OfflineContext';
import { useAppTheme, useThemedStyles } from '../context/ThemeContext';
import { FileUploadAsset, amcApi, documentsApi, extractErrorMessage, productsApi, } from '../services/api';
import { shareDocumentRecord } from '../services/pdfService';
import { loadCachedSlice, saveCachedSlice } from '../services/storage';
import { Radii, Spacing, ThemePalette } from '../theme/tokens';
import { AmcRecord, Product } from '../types';
import { addMonthsIso, formatCurrency, formatReadableDate, toIsoDateOnly } from '../utils/dateUtils';

export default function AmcScreen() {
  const { productId: paramProductId } = useLocalSearchParams<{ productId?: string }>();
  const { user } = useAuth();
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const userId = user?.id;
  const { isOnline } = useOffline();

  const [amcs, setAmcs] = useState<AmcRecord[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [filter, setFilter] = useState('All');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Add / Edit Modal
  const [modalOpen, setModalOpen] = useState(Boolean(paramProductId));
  const [editingId, setEditingId] = useState<string | null>(null);
  const [selectedProductId, setSelectedProductId] = useState(paramProductId || '');
  const [providerName, setProviderName] = useState('');
  const [contractNumber, setContractNumber] = useState('');
  const [providerPhone, setProviderPhone] = useState('');
  const [startDate, setStartDate] = useState(toIsoDateOnly(new Date()));
  const [endDate, setEndDate] = useState(addMonthsIso(toIsoDateOnly(new Date()), 12));
  const [cost, setCost] = useState('0');
  const [visitFreq, setVisitFreq] = useState('6');
  const [totalVisits, setTotalVisits] = useState('2');
  const [notes, setNotes] = useState('');
  const [docAsset, setDocAsset] = useState<FileUploadAsset | null>(null);
  const [saving, setSaving] = useState(false);

  const loadAmcs = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      try {
        setError(null);
        if (!isOnline && userId) {
          const cached = await loadCachedSlice<AmcRecord[]>(userId, 'amcs');
          if (cached) {
            setAmcs(filter === 'All' ? cached : cached.filter((i) => i.status === filter));
            return;
          }
        }
        const [list, prods] = await Promise.all([
          amcApi.list({ status: filter !== 'All' ? filter : undefined }),
          productsApi.list({ sort: 'recent' }),
        ]);
        setAmcs(list);
        setProducts(prods);
        if (!selectedProductId && prods.length > 0) setSelectedProductId(prods[0].id);
        if (userId && filter === 'All') await saveCachedSlice(userId, 'amcs', list);
      } catch (err) {
        setError(extractErrorMessage(err));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [filter, isOnline, selectedProductId, userId]
  );

  useFocusEffect(
    useCallback(() => {
      void loadAmcs(false);
    }, [loadAmcs])
  );

  const openModal = (item?: AmcRecord) => {
    if (item) {
      setEditingId(item._id);
      setProviderName(item.providerName);
      setContractNumber(item.contractNumber || '');
      setProviderPhone(item.providerPhone || '');
      setStartDate(toIsoDateOnly(item.startDate));
      setEndDate(toIsoDateOnly(item.endDate));
      setCost(String(item.cost ?? 0));
      setVisitFreq(String(item.visitFrequencyMonths ?? 6));
      setTotalVisits(String(item.scheduledVisitsCount ?? 2));
      setNotes(item.notes || '');
    } else {
      setEditingId(null);
      setProviderName('');
      setContractNumber('');
      setProviderPhone('');
      setStartDate(toIsoDateOnly(new Date()));
      setEndDate(addMonthsIso(toIsoDateOnly(new Date()), 12));
      setCost('0');
      setVisitFreq('6');
      setTotalVisits('2');
      setNotes('');
      setDocAsset(null);
    }
    setModalOpen(true);
  };

  const handleSave = async () => {
    if (!editingId && !selectedProductId) return Alert.alert('Required', 'Select a product first.');
    if (!providerName.trim()) return Alert.alert('Required', 'Provider name is required.');

    setSaving(true);
    try {
      let contractDocumentId: string | undefined;
      if (docAsset) {
        const doc = await documentsApi.upload({
          file: docAsset,
          title: `${providerName.trim()} AMC Contract`,
          type: 'AMC Contract',
          productId: selectedProductId || undefined,
        });
        contractDocumentId = doc._id;
      }
      const payload = {
        providerName: providerName.trim(),
        contractNumber: contractNumber.trim() || undefined,
        providerPhone: providerPhone.trim() || undefined,
        startDate,
        endDate,
        cost: Number(cost || 0),
        visitFrequencyMonths: Math.max(1, Number(visitFreq || 6)),
        scheduledVisitsCount: Math.max(0, Number(totalVisits || 2)),
        contractDocumentId,
        notes: notes.trim() || undefined,
      };
      if (editingId) await amcApi.update(editingId, payload);
      else await amcApi.create({ ...payload, productId: selectedProductId });

      setModalOpen(false);
      await loadAmcs(false);
    } catch (err) {
      Alert.alert('Error', extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const pickDoc = async () => {
    const res = await DocumentPicker.getDocumentAsync({ type: ['image/*', 'application/pdf'], copyToCacheDirectory: true });
    if (!res.canceled && res.assets[0]) {
      const a = res.assets[0];
      setDocAsset({ uri: a.uri, name: a.name || 'amc.pdf', mimeType: a.mimeType || 'application/pdf' });
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.topBar}>
        <OfflineBanner />
        <View style={styles.headerRow}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {['All', 'Active', 'Expiring Soon', 'Expired'].map((st) => (
              <Chip key={st} selected={filter === st} onPress={() => setFilter(st)} style={[styles.chip, filter === st && styles.chipSel]}>
                {st}
              </Chip>
            ))}
          </ScrollView>
          <Pressable onPress={() => openModal()} style={styles.addBtn}>
            <MaterialCommunityIcons name="plus" size={22} color="#FFFFFF" />
          </Pressable>
        </View>
      </View>

      {error ? <View style={styles.pad}><ErrorBanner message={error} onRetry={() => void loadAmcs(false)} /></View> : null}

      {loading && amcs.length === 0 ? (
        <View style={styles.center}><ActivityIndicator size="large" color={colors.primary} /></View>
      ) : (
        <FlatList
          data={amcs}
          keyExtractor={(item) => item._id}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void loadAmcs(true)} tintColor={colors.primary} />}
          ListEmptyComponent={
            <EmptyState
              icon="file-certificate-outline"
              title="No AMC contracts yet"
              subtitle="Track Annual Maintenance Contracts, service visits, and renewals."
              actionLabel="Add AMC Contract"
              onAction={() => openModal()}
            />
          }
          renderItem={({ item }) => {
            const prod = typeof item.productId === 'object' ? item.productId : null;
            const docObj = typeof item.contractDocumentId === 'object' && item.contractDocumentId ? item.contractDocumentId : null;
            return (
              <AppCard style={styles.card}>
                <View style={styles.cardTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.title}>{item.providerName}</Text>
                    <Text style={styles.sub}>
                      {prod ? `${prod.brand} ${prod.productName}` : 'Product'}
                      {item.contractNumber ? ` • #${item.contractNumber}` : ''}
                    </Text>
                  </View>
                  <StatusBadge status={item.status} />
                </View>
                <Text style={styles.meta}>
                  {formatReadableDate(item.startDate)} → {formatReadableDate(item.endDate)} ({item.remainingDays}d left)
                </Text>
                <Text style={styles.meta}>
                  Visits: {item.completedVisitsCount}/{item.scheduledVisitsCount} •{' '}
                  {formatCurrency(item.cost, 'USD', user?.privacyHideAmounts)}
                </Text>
                <View style={styles.actions}>
                  <Button
                    mode="contained-tonal"
                    compact
                    icon="check"
                    onPress={() => void amcApi.logVisit(item._id).then(() => loadAmcs(false)).catch((e) => Alert.alert('Error', extractErrorMessage(e)))}
                  >
                    Log Visit
                  </Button>
                  {docObj ? (
                    <Button mode="text" compact onPress={() => void shareDocumentRecord(docObj).catch((e) => Alert.alert('Error', extractErrorMessage(e)))}>
                      Contract
                    </Button>
                  ) : null}
                  <Button mode="text" compact onPress={() => openModal(item)}>Edit</Button>
                  <Button
                    mode="text"
                    compact
                    textColor={colors.danger}
                    onPress={() =>
                      Alert.alert('Delete AMC', `Remove ${item.providerName}?`, [
                        { text: 'Cancel', style: 'cancel' },
                        { text: 'Delete', style: 'destructive', onPress: () => void amcApi.remove(item._id).then(() => loadAmcs(false)).catch((e) => Alert.alert('Error', extractErrorMessage(e))) },
                      ])
                    }
                  >
                    Delete
                  </Button>
                </View>
              </AppCard>
            );
          }}
        />
      )}

      <Modal visible={modalOpen} transparent animationType="slide">
        <View style={styles.modalBg}>
          <ScrollView contentContainerStyle={styles.modalScroll} keyboardShouldPersistTaps="handled">
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>{editingId ? 'Edit AMC Contract' : 'Add AMC Contract'}</Text>
              {!editingId ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                  {products.map((p) => (
                    <Chip key={p.id} selected={selectedProductId === p.id} onPress={() => setSelectedProductId(p.id)} style={styles.chip}>
                      {p.brand} {p.productName}
                    </Chip>
                  ))}
                </ScrollView>
              ) : null}
              <TextInput mode="outlined" label="Provider Name *" value={providerName} onChangeText={setProviderName} style={styles.input} />
              <View style={styles.row}>
                <TextInput mode="outlined" label="Contract #" value={contractNumber} onChangeText={setContractNumber} style={[styles.input, { flex: 1 }]} />
                <TextInput mode="outlined" label="Cost" value={cost} onChangeText={setCost} keyboardType="decimal-pad" style={[styles.input, { flex: 1 }]} />
              </View>
              <TextInput mode="outlined" label="Provider Phone" value={providerPhone} onChangeText={setProviderPhone} keyboardType="phone-pad" style={styles.input} />
              <DatePickerField label="Start Date *" value={startDate} onChange={setStartDate} />
              <DatePickerField label="Expiry Date *" value={endDate} onChange={setEndDate} />
              <View style={styles.row}>
                <TextInput mode="outlined" label="Visit Every (Mo)" value={visitFreq} onChangeText={setVisitFreq} keyboardType="number-pad" style={[styles.input, { flex: 1 }]} />
                <TextInput mode="outlined" label="Included Visits" value={totalVisits} onChangeText={setTotalVisits} keyboardType="number-pad" style={[styles.input, { flex: 1 }]} />
              </View>
              <Button mode="outlined" icon="file-upload-outline" onPress={pickDoc} style={{ marginBottom: Spacing.md }}>
                {docAsset ? docAsset.name : 'Upload Contract PDF/Image'}
              </Button>
              <TextInput mode="outlined" label="Notes" value={notes} onChangeText={setNotes} multiline numberOfLines={2} style={styles.input} />
              <View style={styles.modalBtns}>
                <Button mode="text" onPress={() => setModalOpen(false)}>Cancel</Button>
                <Button mode="contained" loading={saving} disabled={saving} buttonColor={colors.buttonBg} onPress={handleSave}>Save</Button>
              </View>
            </View>
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

const createStyles = (Palette: ThemePalette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: Palette.background },
  topBar: { backgroundColor: Palette.surface, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, borderBottomWidth: 1, borderBottomColor: Palette.border },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  chips: { gap: 8, paddingVertical: 4 },
  chip: { backgroundColor: Palette.background },
  chipSel: { backgroundColor: Palette.primaryLight },
  addBtn: { width: 42, height: 42, borderRadius: Radii.md, backgroundColor: Palette.buttonBg, alignItems: 'center', justifyContent: 'center' },
  pad: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.md },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  list: { padding: Spacing.lg, paddingBottom: Spacing.xxxl },
  card: { marginBottom: Spacing.md },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8, marginBottom: 6 },
  title: { fontSize: 16, fontWeight: '700', color: Palette.textPrimary },
  sub: { fontSize: 13, color: Palette.textSecondary, marginTop: 2 },
  meta: { fontSize: 12, color: Palette.textMuted, marginTop: 2 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: Spacing.md, paddingTop: Spacing.sm, borderTopWidth: 1, borderTopColor: Palette.border },
  modalBg: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.55)', justifyContent: 'center' },
  modalScroll: { flexGrow: 1, justifyContent: 'center', padding: Spacing.lg },
  modalCard: { backgroundColor: Palette.surface, borderRadius: Radii.lg, padding: Spacing.xl },
  modalTitle: { fontSize: 18, fontWeight: '800', color: Palette.textPrimary, marginBottom: Spacing.sm },
  input: { marginBottom: Spacing.md, backgroundColor: Palette.surface },
  row: { flexDirection: 'row', gap: Spacing.sm },
  modalBtns: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.sm },
});
