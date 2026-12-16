/** Holds back a write until input pauses, so typing doesn't recompute the sheet on every key. */
export function deferred<T>(write: (value: T) => void, delay: number) {
  let waiting: { value: T } | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  function flush() {
    clearTimeout(timer);
    if (!waiting) return;
    const { value } = waiting;
    waiting = undefined;
    write(value);
  }
  function push(value: T) {
    waiting = { value };
    clearTimeout(timer);
    timer = setTimeout(flush, delay);
  }
  return { push, flush };
}
