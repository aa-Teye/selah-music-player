import React from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useColors, useTheme, useThemedStyles } from '../theme/ThemeContext';
import { useTourTarget } from '../tour/tourTargets';

export default function TopHeader({
  streakDays,
  searchQuery,
  onSearchChange,
  onOpenMenu,
  account,
  onOpenAccount,
  onSubmitSearch, // Enter / the keyboard's search key
  wide = false // computer window with the sidebar: one row, search first, no title
}) {
  const c = useColors();
  const styles = useThemedStyles(makeStyles);
  const { scheme, setMode } = useTheme();
  const isDark = scheme === 'dark';
  const accountTourRef = useTourTarget('header-account');
  const menuTourRef = useTourTarget('open-menu');
  const searchBar = (
    <View style={[styles.searchBar, wide && styles.searchBarWide]}>
      <Ionicons name="search" size={16} color={c.textMuted} style={styles.searchIcon} />
      <TextInput
        placeholder="Search your songs & YouTube (Enter = YouTube)"
        placeholderTextColor={c.textSubtle}
        value={searchQuery}
        onChangeText={onSearchChange}
        style={styles.searchInput}
        returnKeyType="search"
        onSubmitEditing={onSubmitSearch}
        testID="header-search"
      />
      {searchQuery ? (
        <TouchableOpacity onPress={() => onSearchChange('')} style={styles.clearBtn}>
          <Ionicons name="close-circle" size={16} color={c.textSubtle} />
        </TouchableOpacity>
      ) : null}
    </View>
  );

  return (
    <View style={[styles.container, wide && styles.containerWide]}>
      <View style={[styles.topRow, wide && styles.topRowWide]}>
        {wide ? (
          searchBar
        ) : (
          <View style={styles.logoRow}>
            <Text style={styles.brandTitle}>Selah</Text>
          </View>
        )}

        <View style={styles.actionsRow}>
          {/* Your account (optional): log in / sign up, Premium and backup */}
          {onOpenAccount && (
            <TouchableOpacity
              ref={accountTourRef}
              onPress={onOpenAccount}
              testID="header-account"
              accessibilityRole="button"
              accessibilityLabel={account && account.user ? `Your account, ${account.user.name || account.user.email}` : 'Log in or create an account'}
              style={[styles.menuBtn, account && account.user && styles.accountBtnOn, account && account.premium && account.premium.active && styles.accountBtnPremium]}
              activeOpacity={0.7}
            >
              {account && account.user ? (
                <Text style={styles.accountInitial}>
                  {String(account.user.name || account.user.email || '?').trim().charAt(0).toUpperCase()}
                </Text>
              ) : (
                <Ionicons name="person-outline" size={19} color={c.text} />
              )}
            </TouchableOpacity>
          )}

          {/* Light / dark mode: one tap */}
          <TouchableOpacity
            onPress={() => setMode(isDark ? 'light' : 'dark')}
            testID="theme-toggle"
            accessibilityRole="button"
            accessibilityLabel={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            style={styles.menuBtn}
            activeOpacity={0.7}
          >
            <Ionicons name={isDark ? 'sunny-outline' : 'moon-outline'} size={20} color={c.text} />
          </TouchableOpacity>

          {/* Hamburger Menu Drawer Button */}
          {onOpenMenu && (
            <TouchableOpacity ref={menuTourRef} onPress={onOpenMenu} testID="open-menu" style={styles.menuBtn} activeOpacity={0.7}>
              <Ionicons name="menu-outline" size={22} color={c.text} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Global Search Bar (on computers it sits in the row above) */}
      {!wide && searchBar}
    </View>
  );
}

const makeStyles = (c) => StyleSheet.create({
  container: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 12,
    backgroundColor: c.bg,
    borderBottomWidth: 1,
    borderBottomColor: c.border
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12
  },
  containerWide: {
    paddingHorizontal: 24,
    paddingTop: 14,
    paddingBottom: 14
  },
  topRowWide: {
    marginBottom: 0,
    gap: 16
  },
  searchBarWide: {
    flex: 1,
    maxWidth: 620
  },
  logoRow: {
    flexDirection: 'row',
    alignItems: 'center'
  },
  brandTitle: {
    fontSize: 24,
    fontWeight: '800',
    color: c.text,
    letterSpacing: 0.5
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: c.surfaceAlt,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: c.border,
    paddingHorizontal: 12,
    height: 42
  },
  searchIcon: {
    marginRight: 8
  },
  searchInput: {
    flex: 1,
    color: c.text,
    fontSize: 13,
    paddingVertical: 0
  },
  clearBtn: {
    padding: 4
  },
  menuBtn: {
    padding: 8,
    backgroundColor: c.surfaceAlt,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: c.border,
    minWidth: 38,
    minHeight: 38,
    alignItems: 'center',
    justifyContent: 'center'
  },
  accountBtnOn: {
    backgroundColor: c.inverse,
    borderColor: c.inverse
  },
  accountBtnPremium: {
    borderColor: '#F59E0B',
    borderWidth: 2
  },
  accountInitial: {
    color: '#FFFFFF',
    fontWeight: '900',
    fontSize: 15
  }
});
