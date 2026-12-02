const listeners = new Set<(identifier: string) => void>();
export function onReminderDismissed(listener: (identifier: string) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export function reminderDismissed(identifier: string) {
  listeners.forEach((listener) => listener(identifier));
}
