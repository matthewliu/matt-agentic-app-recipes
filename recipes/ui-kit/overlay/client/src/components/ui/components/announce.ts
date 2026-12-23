import * as React from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

/**
 * Speaks `message` on iOS when it appears or changes. iOS VoiceOver ignores role="alert" and aria-live in
 * React Native, so an error that shows up after a press is silent without this. The web and Android read
 * the element's alert role or live region instead.
 */
export function useAnnounce(message: string | null | undefined) {
  React.useEffect(() => {
    if (Platform.OS === 'ios' && message) AccessibilityInfo.announceForAccessibility(message);
  }, [message]);
}
