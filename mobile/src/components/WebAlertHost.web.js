// Browsers have no Alert pop-up in React Native, so Selah's messages and questions
// ("Delete my account forever?", "Report these lyrics", ...) would silently do nothing.
// This shows them as Selah pop-ups instead, with the same buttons.
import React, { useEffect, useState } from 'react';
import { Alert, Modal, View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useColors } from '../theme/ThemeContext';

let show = null;
const waiting = [];

Alert.alert = (title, message, buttons) => {
  const item = {
    title: title || '',
    message: message || '',
    buttons: Array.isArray(buttons) && buttons.length > 0 ? buttons : [{ text: 'OK' }]
  };
  if (show) show(item);
  else waiting.push(item);
};

export default function WebAlertHost() {
  const c = useColors();
  const [queue, setQueue] = useState([]);

  useEffect(() => {
    show = (item) => setQueue((q) => [...q, item]);
    if (waiting.length > 0) setQueue((q) => [...q, ...waiting.splice(0)]);
    return () => {
      show = null;
    };
  }, []);

  const current = queue[0];
  if (!current) return null;

  const close = (button) => {
    setQueue((q) => q.slice(1));
    if (button && typeof button.onPress === 'function') setTimeout(() => button.onPress(), 0);
  };
  const cancel = current.buttons.find((b) => b.style === 'cancel');
  const stacked = current.buttons.length > 2;

  return (
    <Modal transparent visible animationType="fade" onRequestClose={() => close(cancel)}>
      <View style={styles.overlay}>
        <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]} testID="web-alert">
          {current.title ? <Text style={[styles.title, { color: c.text }]}>{current.title}</Text> : null}
          {current.message ? <Text style={[styles.message, { color: c.textSecondary }]}>{current.message}</Text> : null}
          <View style={[styles.buttons, stacked && styles.buttonsStacked]}>
            {current.buttons.map((b, i) => {
              const strong = b.style !== 'cancel' && i === current.buttons.length - 1;
              const danger = b.style === 'destructive';
              return (
                <TouchableOpacity
                  key={`${b.text}-${i}`}
                  onPress={() => close(b)}
                  style={[
                    styles.button,
                    stacked && styles.buttonStacked,
                    { borderColor: c.border, backgroundColor: strong ? (danger ? '#DC2626' : c.inverse) : c.surfaceAlt }
                  ]}
                  testID={`web-alert-${b.text}`}
                >
                  <Text style={[styles.buttonText, { color: strong ? '#FFFFFF' : danger ? '#DC2626' : c.ink }]}>{b.text}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center', padding: 16 },
  card: { width: '100%', maxWidth: 420, borderRadius: 18, borderWidth: 1, padding: 20 },
  title: { fontSize: 18, fontWeight: '900', marginBottom: 8 },
  message: { fontSize: 15, lineHeight: 21, marginBottom: 16 },
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, flexWrap: 'wrap' },
  buttonsStacked: { flexDirection: 'column-reverse', alignItems: 'stretch' },
  button: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12, borderWidth: 1, alignItems: 'center' },
  buttonStacked: { width: '100%' },
  buttonText: { fontWeight: '800', fontSize: 14 }
});
