import { MaterialCommunityIcons } from '@expo/vector-icons';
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
import { ActivityIndicator, Button, Chip, TextInput } from 'react-native-paper';
import {
  AppCard,
  EmptyState,
  ErrorBanner,
  OfflineBanner,
  StatusBadge,
} from '../components/ui/Common';
import { DatePickerField } from '../components/ui/DatePickerField';
import { useAuth } from '../context/AuthContext';
import { useOffline } from '../context/OfflineContext';
import { useAppTheme, useThemedStyles } from '../context/ThemeContext';
import { extractErrorMessage, maintenanceApi, productsApi } from '../services/api';
import { loadCachedSlice, saveCachedSlice } from '../services/storage';
import { Radii, Spacing, ThemePalette } from '../theme/tokens';
import { MaintenanceRecord, Product } from '../types';
import { addMonthsIso, formatCurrency, formatReadableDate, toIsoDateOnly } from '../utils/dateUtils';

const PRESETS = [
  { title: 'AC Filter & Coil Servicing', serviceType: 'AC Servicing', freq: '6' },
  { title: 'Water Purifier Filter Replacement', serviceType: 'Filter Replacement', freq: '6' },
  { title: 'Laptop Thermal & Fan Cleaning', serviceType: 'Laptop Servicing', freq: '12' },
  { title: 'Washing Machine Descaling', serviceType: 'Appliance Care', freq: '3' },
  { title: 'Refrigerator Condenser Cleaning', serviceType: 'Refrigerator Care', freq: '12' },
];

export default function MaintenanceScreen() {
  const { productId: paramProductId } = useLocalSearchParams<{ productId?: string }>();
  const { user } = useAuth();
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const userId = user?.id;
  const { isOnline, queueMutation } = useOffline();

  const [items, setItems] = useState<MaintenanceRecord[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [filter, setFilter] = useState<'All' | 'Scheduled' | 'Completed'>('All');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Add / Edit Schedule Modal
  const [formOpen, setFormOpen] = useState(Boolean(paramProductId));
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingVersion, setEditingVersion] = useState(1);
  const [selectedProductId, setSelectedProductId] = useState(paramProductId || '');
  const [title, setTitle] = useState('');
  const [serviceType, setServiceType] = useState('Routine Servicing');
  const [freqMonths, setFreqMonths] = useState('6');
  const [nextDate, setNextDate] = useState(addMonthsIso(toIsoDateOnly(new Date()), 6));
  const [provider, setProvider] = useState('');
  const [estCost, setEstCost] = useState('0');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // Complete Service Modal
  const [completeTarget, setCompleteTarget] = useState<MaintenanceRecord | null>(null);
  const [serviceCost, setServiceCost] = useState('0');
  const [serviceProvider, setServiceProvider] = useState('');
  const [serviceNotes, setServiceNotes] = useState('');

  const loadList = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      try {
        setError(null);
        if (!isOnline && userId) {
          const cached = await loadCachedSlice<MaintenanceRecord[]>(userId, 'maintenances');
          if (cached) {
            setItems(filter === 'All' ? cached : cached.filter((m) => m.status === filter));
            return;
          }
        }
        const [data, prods] = await Promise.all([
          maintenanceApi.list({ status: filter !== 'All' ? filter : undefined }),
          productsApi.list({ sort: 'recent' }),
        ]);
        setItems(data);
        setProducts(prods);
        if (!selectedProductId && prods.length > 0) setSelectedProductId(prods[0].id);
        if (userId && filter === 'All') await saveCachedSlice(userId, 'maintenances', data);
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
      void loadList(false);
    }, [loadList])
  );

  const openForm = (item?: MaintenanceRecord) => {
    if (item) {
      setEditingId(item._id);
      setEditingVersion(item.version || 1);
      setTitle(item.title);
      setServiceType(item.serviceType);
      setFreqMonths(String(item.frequencyMonths));
      setNextDate(toIsoDateOnly(item.nextServiceDate));
      setProvider(item.serviceProvider || '');
      setEstCost(String(item.estimatedCost ?? 0));
      setNotes(item.notes || '');
    } else {
      setEditingId(null);
      setTitle('');
      setServiceType('Routine Servicing');
      setFreqMonths('6');
      setNextDate(addMonthsIso(toIsoDateOnly(new Date()), 6));
      setProvider('');
      setEstCost('0');
      setNotes('');
    }
    setFormOpen(true);
  };

  const handleSaveSchedule = async () => {
    if (!editingId && !selectedProductId) return Alert.alert('Required', 'Select a product first.');
    if (!title.trim()) return Alert.alert('Required', 'Title is required.');

    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        serviceType: serviceType.trim() || 'Routine Servicing',
        frequencyMonths: Math.max(0, Number(freqMonths || 0)),
        nextServiceDate: nextDate,
        serviceProvider: provider.trim() || undefined,
        estimatedCost: Math.max(0, Number(estCost || 0)),
        notes: notes.trim() || undefined,
      };
      if (editingId) {
        if (isOnline) await maintenanceApi.update(editingId, { ...payload, version: editingVersion });
        else {
          await queueMutation({
            type: 'UPDATE_MAINTENANCE_NOTE',
            targetId: editingId,
            payload: { notes: payload.notes || '' },
            baseVersion: editingVersion,
          });
          Alert.alert('Queued Offline', 'Maintenance note queued for sync.');
        }
      } else if (isOnline) {
        await maintenanceApi.create({ ...payload, productId: selectedProductId });
      } else {
        await queueMutation({
          type: 'CREATE_MAINTENANCE',
          payload: { ...payload, productId: selectedProductId },
        });
        Alert.alert('Queued Offline', 'Schedule saved offline and queued for sync.');
      }
      setFormOpen(false);
      await loadList(false);
    } catch (err) {
      Alert.alert('Error', extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleCompleteSubmit = async () => {
    if (!completeTarget) return;
    setSaving(true);
    try {
      const payload = {
        cost: Number(serviceCost || 0),
        serviceProvider: serviceProvider.trim() || undefined,
        notes: serviceNotes.trim() || undefined,
      };
      if (isOnline) {
        await maintenanceApi.complete(completeTarget._id, payload);
        setCompleteTarget(null);
        await loadList(false);
      } else {
        await queueMutation({
          type: 'COMPLETE_MAINTENANCE',
          targetId: completeTarget._id,
          payload,
          baseVersion: completeTarget.version,
        });
        setCompleteTarget(null);
        Alert.alert('Queued Offline', 'Maintenance completion queued for sync.');
      }
    } catch (err) {
      Alert.alert('Error', extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.topBar}>
        <OfflineBanner />
        <View style={styles.headerRow}>
          <View style={styles.chips}>
            {(['All', 'Scheduled', 'Completed'] as const).map((st) => (
              <Chip key={st} selected={filter === st} onPress={() => setFilter(st)} style={[styles.chip, filter === st && styles.chipSel]}>
                {st}
              </Chip>
            ))}
          </View>
          <Pressable onPress={() => openForm()} style={styles.addBtn}>
            <MaterialCommunityIcons name="plus" size={22} color="#FFFFFF" />
          </Pressable>
        </View>
      </View>

      {error ? <View style={styles.pad}><ErrorBanner message={error} onRetry={() => void loadList(false)} /></View> : null}

      {loading && items.length === 0 ? (
        <View style={styles.center}><ActivityIndicator size="large" color={colors.primary} /></View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item._id}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void loadList(true)} tintColor={colors.primary} />}
          ListEmptyComponent={
            <EmptyState
              icon="tools"
              title="No maintenance schedules"
              subtitle="Set recurring reminders for AC servicing, filter replacements, and laptop care."
              actionLabel="Schedule Maintenance"
              onAction={() => openForm()}
            />
          }
          renderItem={({ item }) => {
            const prod = typeof item.productId === 'object' ? item.productId : null;
            return (
              <AppCard style={styles.card}>
                <View style={styles.cardTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.title}>{item.title}</Text>
                    <Text style={styles.sub}>{prod ? `${prod.brand} ${prod.productName}` : 'Product'} • {item.serviceType}</Text>
                  </View>
                  <StatusBadge status={item.isOverdue ? 'Overdue' : item.status} />
                </View>
                <Text style={styles.meta}>
                  Next: {formatReadableDate(item.nextServiceDate)} ({item.daysUntilDue < 0 ? `${Math.abs(item.daysUntilDue)}d overdue` : `in ${item.daysUntilDue}d`})
                </Text>
                <Text style={styles.meta}>
                  Last: {item.lastServiceDate ? formatReadableDate(item.lastServiceDate) : 'Never'} • History: {item.history?.length || 0} • Est.{' '}
                  {formatCurrency(item.estimatedCost, 'USD', user?.privacyHideAmounts)}
                </Text>
                <View style={styles.actions}>
                  <Button
                    mode="contained-tonal"
                    compact
                    icon="check-circle-outline"
                    onPress={() => {
                      setCompleteTarget(item);
                      setServiceCost(String(item.estimatedCost || 0));
                      setServiceProvider(item.serviceProvider || '');
                      setServiceNotes('');
                    }}
                  >
                    Mark Serviced
                  </Button>
                  <Button mode="text" compact onPress={() => openForm(item)}>Edit</Button>
                  <Button
                    mode="text"
                    compact
                    textColor={colors.danger}
                    onPress={() =>
                      Alert.alert('Delete Schedule', `Remove "${item.title}"?`, [
                        { text: 'Cancel', style: 'cancel' },
                        { text: 'Delete', style: 'destructive', onPress: () => void maintenanceApi.remove(item._id).then(() => loadList(false)).catch((e) => Alert.alert('Error', extractErrorMessage(e))) },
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

      {/* Add / Edit Schedule Modal */}
      <Modal visible={formOpen} transparent animationType="slide">
        <View style={styles.modalBg}>
          <ScrollView contentContainerStyle={styles.modalScroll} keyboardShouldPersistTaps="handled">
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>{editingId ? 'Edit Maintenance' : 'Schedule Maintenance'}</Text>
              {!editingId ? (
                <>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                    {PRESETS.map((p) => (
                      <Chip
                        key={p.title}
                        onPress={() => {
                          setTitle(p.title);
                          setServiceType(p.serviceType);
                          setFreqMonths(p.freq);
                          setNextDate(addMonthsIso(toIsoDateOnly(new Date()), Number(p.freq)));
                        }}
                        style={styles.chip}
                      >
                        {p.serviceType}
                      </Chip>
                    ))}
                  </ScrollView>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                    {products.map((p) => (
                      <Chip key={p.id} selected={selectedProductId === p.id} onPress={() => setSelectedProductId(p.id)} style={styles.chip}>
                        {p.brand} {p.productName}
                      </Chip>
                    ))}
                  </ScrollView>
                </>
              ) : null}
              <TextInput mode="outlined" label="Title *" value={title} onChangeText={setTitle} style={styles.input} />
              <TextInput mode="outlined" label="Service Type" value={serviceType} onChangeText={setServiceType} style={styles.input} />
              <DatePickerField label="Next Service Date *" value={nextDate} onChange={setNextDate} />
              <View style={styles.row}>
                <TextInput mode="outlined" label="Repeat (Mo, 0=once)" value={freqMonths} onChangeText={setFreqMonths} keyboardType="number-pad" style={[styles.input, { flex: 1 }]} />
                <TextInput mode="outlined" label="Est. Cost" value={estCost} onChangeText={setEstCost} keyboardType="decimal-pad" style={[styles.input, { flex: 1 }]} />
              </View>
              <TextInput mode="outlined" label="Service Provider" value={provider} onChangeText={setProvider} style={styles.input} />
              <TextInput mode="outlined" label="Notes" value={notes} onChangeText={setNotes} multiline numberOfLines={2} style={styles.input} />
              <View style={styles.modalBtns}>
                <Button mode="text" onPress={() => setFormOpen(false)}>Cancel</Button>
                <Button mode="contained" loading={saving} disabled={saving} buttonColor={colors.buttonBg} onPress={handleSaveSchedule}>Save</Button>
              </View>
            </View>
          </ScrollView>
        </View>
      </Modal>

      {/* Complete Service Modal */}
      <Modal visible={Boolean(completeTarget)} transparent animationType="slide">
        <View style={styles.modalBg}>
          <View style={[styles.modalCard, { margin: Spacing.lg }]}>
            <Text style={styles.modalTitle}>Log Completed Maintenance</Text>
            <Text style={styles.sub}>{completeTarget?.title}</Text>
            <TextInput mode="outlined" label="Cost" value={serviceCost} onChangeText={setServiceCost} keyboardType="decimal-pad" style={styles.input} />
            <TextInput mode="outlined" label="Service Provider" value={serviceProvider} onChangeText={setServiceProvider} style={styles.input} />
            <TextInput mode="outlined" label="Notes" value={serviceNotes} onChangeText={setServiceNotes} multiline numberOfLines={2} style={styles.input} />
            <View style={styles.modalBtns}>
              <Button mode="text" onPress={() => setCompleteTarget(null)}>Cancel</Button>
              <Button mode="contained" loading={saving} disabled={saving} buttonColor={colors.buttonBg} onPress={handleCompleteSubmit}>Save</Button>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const createStyles = (Palette: ThemePalette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: Palette.background },
  topBar: { backgroundColor: Palette.surface, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, borderBottomWidth: 1, borderBottomColor: Palette.border },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  chips: { flexDirection: 'row', gap: 8, paddingVertical: 4 },
  chip: { backgroundColor: Palette.background },
  chipSel: { backgroundColor: Palette.primaryLight },
  addBtn: { width: 42, height: 42, borderRadius: Radii.md, backgroundColor: Palette.buttonBg, alignItems: 'center', justifyContent: 'center' },
  pad: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.md },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  list: { padding: Spacing.lg, paddingBottom: Spacing.xxxl },
  card: { marginBottom: Spacing.md },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8, marginBottom: 6 },
  title: { fontSize: 16, fontWeight: '700', color: Palette.textPrimary },
  sub: { fontSize: 13, color: Palette.textSecondary, marginBottom: 4 },
  meta: { fontSize: 12, color: Palette.textMuted, marginTop: 2 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: Spacing.md, paddingTop: Spacing.sm, borderTopWidth: 1, borderTopColor: Palette.border },
  modalBg: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.55)', justifyContent: 'center' },
  modalScroll: { flexGrow: 1, justifyContent: 'center', padding: Spacing.lg },
  modalCard: { backgroundColor: Palette.surface, borderRadius: Radii.lg, padding: Spacing.xl },
  modalTitle: { fontSize: 18, fontWeight: '800', color: Palette.textPrimary, marginBottom: Spacing.sm },
  input: { marginBottom: Spacing.md, backgroundColor: Palette.surface },
  row: { flexDirection: 'row', gap: Spacing.sm },
  modalBtns: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.sm },
});
