import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useState } from 'react';
import {
  Alert,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { ActivityIndicator, Button, Checkbox, Chip, TextInput } from 'react-native-paper';
import { AppCard, EmptyState, ErrorBanner, StatusBadge } from '../components/ui/Common';
import { useAppTheme, useThemedStyles } from '../context/ThemeContext';
import { claimsApi, documentsApi, extractErrorMessage, productsApi } from '../services/api';
import { Radii, Spacing, ThemePalette } from '../theme/tokens';
import { CLAIM_STATUSES, ClaimStatus, Product, WarrantyClaimRecord } from '../types';
import { formatReadableDate } from '../utils/dateUtils';

export default function ClaimsScreen() {
  const { productId: paramProductId } = useLocalSearchParams<{ productId?: string }>();
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const [claims, setClaims] = useState<WarrantyClaimRecord[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [disclaimer, setDisclaimer] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Create / Manage Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [selectedProductId, setSelectedProductId] = useState(paramProductId || '');
  const [prepWarrantyStatus, setPrepWarrantyStatus] = useState('');
  const [checklist, setChecklist] = useState<WarrantyClaimRecord['checklist']>([]);
  const [center, setCenter] = useState('');
  const [refNumber, setRefNumber] = useState('');
  const [phone, setPhone] = useState('');
  const [issue, setIssue] = useState('');
  const [status, setStatus] = useState<ClaimStatus>('Not Started');
  const [notes, setNotes] = useState('');
  const [docIds, setDocIds] = useState<string[]>([]);
  const [docNames, setDocNames] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const loadClaims = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      try {
        setError(null);
        const [res, prods] = await Promise.all([
          claimsApi.list({ status: statusFilter !== 'All' ? statusFilter : undefined }),
          productsApi.list({ sort: 'recent' }),
        ]);
        setClaims(res.data);
        setDisclaimer(res.disclaimer);
        setProducts(prods);
      } catch (err) {
        setError(extractErrorMessage(err));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [statusFilter]
  );

  const openModal = useCallback(async (claim?: WarrantyClaimRecord, initialPid?: string) => {
    if (claim) {
      setEditingId(claim._id);
      setSelectedProductId(typeof claim.productId === 'string' ? claim.productId : claim.productId._id);
      setCenter(claim.manufacturerOrCenter);
      setRefNumber(claim.claimReferenceNumber || '');
      setPhone(claim.contactPhone || '');
      setIssue(claim.issueSummary);
      setStatus(claim.status);
      setNotes(claim.notes || '');
      setChecklist(claim.checklist || []);
      setDocIds(claim.supportingDocumentIds?.map((d) => d._id) || []);
      setDocNames(claim.supportingDocumentIds?.map((d) => d.title) || []);
      setPrepWarrantyStatus('');
    } else {
      const pid = initialPid || products[0]?.id || '';
      setEditingId(null);
      setSelectedProductId(pid);
      setCenter('');
      setRefNumber('');
      setPhone('');
      setIssue('');
      setStatus('Not Started');
      setNotes('');
      setDocIds([]);
      setDocNames([]);
      if (pid) {
        try {
          const prep = await claimsApi.prepare(pid);
          setPrepWarrantyStatus(prep.warrantyMetrics.warrantyStatus);
          setChecklist(prep.checklist);
        } catch {
          setChecklist([]);
        }
      }
    }
    setModalOpen(true);
  }, [products]);

  useFocusEffect(
    useCallback(() => {
      void loadClaims(false);
    }, [loadClaims])
  );

  const selectProduct = async (pid: string) => {
    setSelectedProductId(pid);
    try {
      const prep = await claimsApi.prepare(pid);
      setPrepWarrantyStatus(prep.warrantyMetrics.warrantyStatus);
      setChecklist(prep.checklist);
    } catch {
      // ignore offline
    }
  };

  const attachDoc = async () => {
    if (!selectedProductId) return;
    const picked = await DocumentPicker.getDocumentAsync({ type: ['image/*', 'application/pdf'], copyToCacheDirectory: true });
    if (!picked.canceled && picked.assets[0]) {
      const a = picked.assets[0];
      try {
        const doc = await documentsApi.upload({
          file: { uri: a.uri, name: a.name || 'claim.pdf', mimeType: a.mimeType || 'application/pdf' },
          title: a.name || 'Claim Document',
          type: 'Claim Document',
          productId: selectedProductId,
        });
        setDocIds((p) => [...p, doc._id]);
        setDocNames((p) => [...p, doc.title]);
      } catch (err) {
        Alert.alert('Upload Failed', extractErrorMessage(err));
      }
    }
  };

  const handleSave = async () => {
    if (!selectedProductId || !center.trim() || !issue.trim()) {
      return Alert.alert('Required', 'Product, service center, and issue description are required.');
    }
    setSaving(true);
    try {
      const payload = {
        manufacturerOrCenter: center.trim(),
        claimReferenceNumber: refNumber.trim() || undefined,
        contactPhone: phone.trim() || undefined,
        issueSummary: issue.trim(),
        status,
        checklist,
        supportingDocumentIds: docIds,
        notes: notes.trim() || undefined,
      };
      if (editingId) await claimsApi.update(editingId, payload);
      else await claimsApi.create({ ...payload, productId: selectedProductId });
      setModalOpen(false);
      await loadClaims(false);
    } catch (err) {
      Alert.alert('Error', extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.topBar}>
        <View style={styles.headerRow}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {['All', ...CLAIM_STATUSES].map((st) => (
              <Chip key={st} selected={statusFilter === st} onPress={() => setStatusFilter(st)} style={[styles.chip, statusFilter === st && styles.chipSel]}>
                {st}
              </Chip>
            ))}
          </ScrollView>
          <Pressable onPress={() => void openModal(undefined, paramProductId)} style={styles.addBtn}>
            <MaterialCommunityIcons name="plus" size={22} color="#FFFFFF" />
          </Pressable>
        </View>
      </View>

      {error ? <View style={styles.pad}><ErrorBanner message={error} onRetry={() => void loadClaims(false)} /></View> : null}

      {disclaimer ? (
        <View style={styles.disclaimer}>
          <MaterialCommunityIcons name="information-outline" size={16} color={colors.textSecondary} />
          <Text style={styles.disclaimerText}>{disclaimer}</Text>
        </View>
      ) : null}

      {loading && claims.length === 0 ? (
        <View style={styles.center}><ActivityIndicator size="large" color={colors.primary} /></View>
      ) : (
        <FlatList
          data={claims}
          keyExtractor={(item) => item._id}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void loadClaims(true)} tintColor={colors.primary} />}
          ListEmptyComponent={
            <EmptyState
              icon="clipboard-check-outline"
              title="No warranty claims"
              subtitle="Prepare claim checklists, store reference numbers, and track claim progress."
              actionLabel="Start New Claim"
              onAction={() => void openModal(undefined, paramProductId)}
            />
          }
          renderItem={({ item }) => {
            const prod = typeof item.productId === 'object' ? item.productId : null;
            const done = item.checklist.filter((c) => c.completed).length;
            return (
              <AppCard style={styles.card}>
                <View style={styles.cardTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.title}>{prod ? `${prod.brand} ${prod.productName}` : 'Product Claim'}</Text>
                    <Text style={styles.sub}>{item.manufacturerOrCenter}</Text>
                  </View>
                  <StatusBadge status={item.status} />
                </View>
                <Text style={styles.issue} numberOfLines={2}>{item.issueSummary}</Text>
                <Text style={styles.meta}>
                  {item.claimReferenceNumber ? `Ref #${item.claimReferenceNumber} • ` : ''}
                  Checklist {done}/{item.checklist.length} • Updated {formatReadableDate(item.updatedAt)}
                </Text>
                <View style={styles.actions}>
                  <Button mode="contained-tonal" compact onPress={() => void openModal(item)}>Manage</Button>
                  <Button
                    mode="text"
                    compact
                    textColor={colors.danger}
                    onPress={() =>
                      Alert.alert('Delete Claim', 'Remove this claim record?', [
                        { text: 'Cancel', style: 'cancel' },
                        { text: 'Delete', style: 'destructive', onPress: () => void claimsApi.remove(item._id).then(() => loadClaims(false)).catch((e) => Alert.alert('Error', extractErrorMessage(e))) },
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
              <Text style={styles.modalTitle}>{editingId ? 'Manage Claim' : 'New Warranty Claim'}</Text>
              {!editingId ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                  {products.map((p) => (
                    <Chip key={p.id} selected={selectedProductId === p.id} onPress={() => void selectProduct(p.id)} style={styles.chip}>
                      {p.brand} {p.productName}
                    </Chip>
                  ))}
                </ScrollView>
              ) : null}
              {prepWarrantyStatus ? <View style={{ marginBottom: Spacing.sm }}><StatusBadge status={prepWarrantyStatus} /></View> : null}
              {checklist.map((c) => (
                <Pressable
                  key={c.key}
                  onPress={() => setChecklist((prev) => prev.map((x) => (x.key === c.key ? { ...x, completed: !x.completed } : x)))}
                  style={styles.checkRow}
                >
                  <Checkbox status={c.completed ? 'checked' : 'unchecked'} color={colors.primary} />
                  <Text style={styles.checkLabel}>{c.label}</Text>
                </Pressable>
              ))}
              <TextInput mode="outlined" label="Manufacturer / Center *" value={center} onChangeText={setCenter} style={styles.input} />
              <View style={styles.row}>
                <TextInput mode="outlined" label="Claim Ref #" value={refNumber} onChangeText={setRefNumber} style={[styles.input, { flex: 1 }]} />
                <TextInput mode="outlined" label="Support Phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" style={[styles.input, { flex: 1 }]} />
              </View>
              <TextInput mode="outlined" label="Issue Description *" value={issue} onChangeText={setIssue} multiline numberOfLines={2} style={styles.input} />
              <View style={styles.statusWrap}>
                {CLAIM_STATUSES.map((st) => (
                  <Chip key={st} selected={status === st} onPress={() => setStatus(st)} style={styles.chip}>{st}</Chip>
                ))}
              </View>
              <Button mode="outlined" icon="paperclip" onPress={attachDoc} style={{ marginBottom: Spacing.sm }}>
                {docNames.length ? `Attached (${docNames.length})` : 'Attach Supporting Document'}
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
  disclaimer: { flexDirection: 'row', gap: 8, marginHorizontal: Spacing.lg, marginTop: Spacing.md, padding: Spacing.md, backgroundColor: Palette.surface, borderRadius: Radii.md, borderWidth: 1, borderColor: Palette.border },
  disclaimerText: { flex: 1, fontSize: 11, color: Palette.textSecondary, lineHeight: 16 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  list: { padding: Spacing.lg, paddingBottom: Spacing.xxxl },
  card: { marginBottom: Spacing.md },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 },
  title: { fontSize: 16, fontWeight: '700', color: Palette.textPrimary },
  sub: { fontSize: 13, color: Palette.primaryAccent, fontWeight: '600', marginTop: 2 },
  issue: { fontSize: 13, color: Palette.textPrimary, marginTop: Spacing.sm },
  meta: { fontSize: 12, color: Palette.textMuted, marginTop: Spacing.xs },
  actions: { flexDirection: 'row', justifyContent: 'space-between', marginTop: Spacing.md, paddingTop: Spacing.sm, borderTopWidth: 1, borderTopColor: Palette.border },
  modalBg: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.55)', justifyContent: 'center' },
  modalScroll: { flexGrow: 1, justifyContent: 'center', padding: Spacing.lg },
  modalCard: { backgroundColor: Palette.surface, borderRadius: Radii.lg, padding: Spacing.xl },
  modalTitle: { fontSize: 18, fontWeight: '800', color: Palette.textPrimary, marginBottom: Spacing.sm },
  checkRow: { flexDirection: 'row', alignItems: 'center' },
  checkLabel: { flex: 1, fontSize: 13, color: Palette.textPrimary },
  input: { marginBottom: Spacing.md, backgroundColor: Palette.surface },
  row: { flexDirection: 'row', gap: Spacing.sm },
  statusWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: Spacing.md },
  modalBtns: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.sm },
});
