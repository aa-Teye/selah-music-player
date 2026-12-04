// Pop-ups on computers (the website and the Windows/Mac app): a centered card, not a sheet
// across the whole bottom of a wide window. Phones keep their usual sheets.
import { Platform } from 'react-native';

const onComputer = Platform.OS === 'web';

/** For the dark background behind a pop-up */
export const computerOverlay = onComputer ? { justifyContent: 'center', padding: 24 } : null;

/** For the pop-up itself: centered, at most maxWidth wide, rounded on every corner */
export const computerCard = (maxWidth = 520) =>
  onComputer ? { width: '100%', maxWidth, alignSelf: 'center', borderRadius: 24, maxHeight: '90%' } : null;
