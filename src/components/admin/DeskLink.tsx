import type { ComponentProps } from 'react';

// Document navigation lets the browser warn before leaving unsaved verse, including on Back.
export function DeskLink(props: ComponentProps<'a'> & { href: string }) {
  return <a {...props} data-desk-native="true" />;
}
