import React from 'react';
import { View, Text, Pressable, StyleSheet, Image, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useColors, useThemedStyles } from '../theme/ThemeContext';
import { useTourTarget } from '../tour/tourTargets';
import { NAV_TABS, SIDE_NAV_WIDTH } from './navTabs';

/**
 * The computer version's menu on the left (wide windows): Selah's sections,
 * Libraries, sound settings and your account. Phones keep the bottom tabs.
 */
function SideNav({ activeTab, onSelectTab, onOpenLibraries, onOpenSound, onOpenAccount, account }) {
  const c = useColors();
  const styles = useThemedStyles(makeStyles);
  // The guided tour points at the sections here, like at the tabs on phones
  const tourRefs = {
    home: useTourTarget('tab-home'),
    player: useTourTarget('tab-player'),
    youtube: useTourTarget('tab-youtube'),
    library: useTourTarget('tab-library'),
    playlists: useTourTarget('tab-playlists')
  };
  const user = account && account.user;

  const Item = ({ id, label, icon, active, onPress, itemRef }) => (
    <Pressable
      ref={itemRef}
      onPress={onPress}
      testID={id ? `side-${id}` : undefined}
      accessibilityRole="button"
      accessibilityState={{ selected: Boolean(active) }}
      accessibilityLabel={label}
      style={({ hovered, pressed }) => [
        styles.item,
        active && styles.itemActive,
        !active && (hovered || pressed) && styles.itemHover
      ]}
    >
      <Ionicons name={icon} size={19} color={active ? c.ink : c.textSecondary} />
      <Text style={[styles.itemText, active && styles.itemTextActive]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );

  return (
    <View style={styles.container} testID="side-nav">
      <View style={styles.brand}>
        <Image source={require('../../assets/logo-emblem.png')} style={styles.logo} resizeMode="contain" />
        <Text style={styles.brandText}>Selah</Text>
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
        <Text style={styles.section}>LISTEN</Text>
        {NAV_TABS.map((t) => (
          <Item
            key={t.id}
            id={t.id}
            label={t.label}
            icon={t.icon}
            active={activeTab === t.id}
            onPress={() => onSelectTab(t.id)}
            itemRef={tourRefs[t.id]}
          />
        ))}

        <Text style={styles.section}>DISCOVER</Text>
        {onOpenLibraries && <Item id="libraries" label="Libraries" icon="library-outline" onPress={onOpenLibraries} />}
        {onOpenSound && <Item id="sound" label="Sound & Sleep" icon="options-outline" onPress={onOpenSound} />}
      </ScrollView>

      {onOpenAccount && (
        <Pressable
          onPress={onOpenAccount}
          testID="side-account"
          accessibilityRole="button"
          accessibilityLabel={user ? `Your account, ${user.name || user.email}` : 'Log in or create an account'}
          style={({ hovered }) => [styles.account, hovered && styles.itemHover]}
        >
          <View style={[styles.avatar, user && styles.avatarOn]}>
            {user ? (
              <Text style={styles.avatarText}>{String(user.name || user.email || '?').trim().charAt(0).toUpperCase()}</Text>
            ) : (
              <Ionicons name="person-outline" size={16} color={c.ink} />
            )}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.accountName} numberOfLines={1}>
              {user ? user.name || user.email : 'Log in'}
            </Text>
            <Text style={styles.accountSub} numberOfLines={1}>
              {user ? 'Account & Backup' : 'Free account, optional'}
            </Text>
          </View>
        </Pressable>
      )}
    </View>
  );
}

const makeStyles = (c) =>
  StyleSheet.create({
    container: {
      width: SIDE_NAV_WIDTH,
      backgroundColor: c.surface,
      borderRightWidth: 1,
      borderRightColor: c.border,
      paddingTop: 18,
      paddingBottom: 12
    },
    brand: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 18, marginBottom: 14 },
    logo: { width: 34, height: 34, borderRadius: 9 },
    brandText: { color: c.text, fontSize: 22, fontWeight: '900', letterSpacing: 0.4 },
    list: { paddingHorizontal: 10, paddingBottom: 12 },
    section: {
      color: c.textFaint,
      fontSize: 11,
      fontWeight: '800',
      letterSpacing: 1.2,
      marginTop: 16,
      marginBottom: 6,
      paddingHorizontal: 10
    },
    item: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingVertical: 10,
      paddingHorizontal: 12,
      borderRadius: 12,
      marginBottom: 2
    },
    itemActive: { backgroundColor: c.surfaceAlt },
    itemHover: { backgroundColor: c.surfaceAlt, opacity: 0.85 },
    itemText: { color: c.textSecondary, fontSize: 14, fontWeight: '600', flex: 1 },
    itemTextActive: { color: c.ink, fontWeight: '800' },
    account: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      marginHorizontal: 10,
      padding: 10,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: c.border
    },
    avatar: {
      width: 34,
      height: 34,
      borderRadius: 17,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: c.surfaceAlt,
      borderWidth: 1,
      borderColor: c.border
    },
    avatarOn: { backgroundColor: c.inverse, borderColor: c.inverse },
    avatarText: { color: '#FFFFFF', fontWeight: '900', fontSize: 15 },
    accountName: { color: c.text, fontSize: 13, fontWeight: '800' },
    accountSub: { color: c.textMuted, fontSize: 11, marginTop: 1 }
  });

export default React.memo(SideNav);
