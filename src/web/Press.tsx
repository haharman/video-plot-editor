import type { ComponentProps } from 'react';

/** Whether text in it was just marked: letting go of the mouse then also clicks, which is not meant. */
const isMarked = (element: Element) => {
  const marked = getSelection();
  return marked !== null && !marked.isCollapsed && (element.contains(marked.anchorNode) || element.contains(marked.focusNode));
};

interface Props extends Omit<ComponentProps<'span'>, 'onClick'> {
  onPress: () => void;
  disabled?: boolean;
}

/** Works like a button, but its text can be marked and copied, which browsers do not allow in a real one. */
export function Press({ onPress, disabled = false, ...rest }: Props) {
  return (
    <span {...rest} role="button" tabIndex={disabled ? -1 : 0} aria-disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        if (!disabled && !isMarked(e.currentTarget)) onPress();
      }}
      // Like the real buttons here, it does not keep the focus after a click: Space and Tab belong to the player.
      onMouseUp={(e) => e.currentTarget.blur()}
      onKeyDown={(e) => {
        if (disabled || e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return;
        e.preventDefault();
        e.stopPropagation();
        onPress();
      }} />
  );
}
