export function createEmitter() {
  const subscribers = new Set();

  function emit(event) {
    subscribers.forEach((handler) => {
      handler(event);
    });
  }

  function subscribe(handler) {
    subscribers.add(handler);
    return () => subscribers.delete(handler);
  }

  return { emit, subscribe };
}
