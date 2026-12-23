// How far the phone keyboard covers the chat page. The message box is pinned at the bottom of the page, so the page
// lifts it by that much. iOS does not move a pinned view for the keyboard. Android draws the app edge to edge and
// does not shrink the page, so without the lift the keyboard covers the whole box.
import * as React from 'react';
import { Keyboard, type KeyboardEvent, LayoutAnimation, Platform, type View } from 'react-native';

// iOS tells before the keyboard moves, with its timing, so the box can move with it. Android tells only after.
function moveWithKeyboard(event: KeyboardEvent) {
  if (Platform.OS !== 'ios' || !event.duration) return;
  LayoutAnimation.configureNext({
    duration: event.duration,
    update: { duration: event.duration, type: LayoutAnimation.Types.keyboard },
  });
}

/**
 * `lift` is the height of the page that the keyboard covers: the page adds it as bottom padding, so the message box
 * sits on the keyboard. It is 0 while the keyboard is closed, and on a host that already shrinks its window for the
 * keyboard. Call `measure` when the page changes size.
 */
export function useKeyboardLift(page: React.RefObject<React.ComponentRef<typeof View> | null>) {
  // The top edge of the keyboard in the window, or null while it is closed.
  const top = React.useRef<number | null>(null);
  const [lift, setLift] = React.useState(0);

  const measure = React.useCallback(() => {
    if (top.current === null) return;
    page.current?.measureInWindow((_x, y, _width, height) => {
      // A measure still on its way after the keyboard closed, or after the page left, changes nothing.
      if (top.current === null) return;
      // The padding is inside the page, so the page's own frame, and this value, stay the same after the lift.
      setLift(Math.max(0, Math.round(y + height - top.current)));
    });
  }, [page]);

  React.useEffect(() => {
    if (Platform.OS === 'web') return;
    const ios = Platform.OS === 'ios';
    const shown = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', (event) => {
      top.current = event.endCoordinates.screenY;
      moveWithKeyboard(event);
      measure();
    });
    const hidden = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', (event) => {
      top.current = null;
      moveWithKeyboard(event);
      setLift(0);
    });
    return () => {
      top.current = null;
      shown.remove();
      hidden.remove();
    };
  }, [measure]);

  return { lift, measure };
}
