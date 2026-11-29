/**
 * WCAG 2.4.3: a control that removes itself (Dismiss, Later) hands focus to the main landmark
 * (tabIndex -1), never to <body>. No scrolling: nothing on screen moves.
 */
export function focusMain(): void {
  document.getElementById('main')?.focus({ preventScroll: true });
}
