import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { useLive, type LiveSource } from "../src/data/useLive.ts";

type Fake = LiveSource & { readyState: number; emit(type: string, data?: unknown): void; closed: boolean };

function fakes() {
  const sources: Fake[] = [];
  const open = () => {
    const listeners = new Map<string, ((e: { data?: string }) => void)[]>();
    const source: Fake = {
      readyState: 1, closed: false,
      addEventListener: (type, fn) => { listeners.set(type, [...(listeners.get(type) ?? []), fn]); },
      close() { this.closed = true; },
      emit: (type, data = {}) => (listeners.get(type) ?? []).forEach((fn) => fn({ data: JSON.stringify(data) })),
    };
    sources.push(source);
    return source;
  };
  return { open, sources };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

const mount = (open: () => LiveSource) =>
  renderHook(() => useLive({ open, enabled: true, onStale: () => {} }));

test("un flux fermé par le serveur (502, 429) est rouvert après 2 s, puis 4 s, jusqu'à 30 s", () => {
  const { open, sources } = fakes();
  mount(open);
  expect(sources).toHaveLength(1);
  const delays = [2000, 4000, 8000, 16000, 30000, 30000];
  for (const [i, delay] of delays.entries()) {
    const last = sources[sources.length - 1]!;
    act(() => { last.readyState = 2; last.emit("error"); });
    act(() => { vi.advanceTimersByTime(delay - 1); });
    expect(sources).toHaveLength(i + 1);
    act(() => { vi.advanceTimersByTime(1); });
    expect(sources).toHaveLength(i + 2);
    expect(last.closed).toBe(true);
  }
});

test("un flux qui se reconnecte seul (état « connexion ») n'est pas rouvert à la main", () => {
  const { open, sources } = fakes();
  mount(open);
  act(() => { sources[0]!.readyState = 0; sources[0]!.emit("error"); });
  act(() => { vi.advanceTimersByTime(60000); });
  expect(sources).toHaveLength(1);
});

test("le délai repart de 2 s quand le serveur répond de nouveau", () => {
  const { open, sources } = fakes();
  mount(open);
  act(() => { sources[0]!.readyState = 2; sources[0]!.emit("error"); });
  act(() => { vi.advanceTimersByTime(2000); });
  act(() => { sources[1]!.readyState = 2; sources[1]!.emit("error"); });
  act(() => { vi.advanceTimersByTime(4000); });
  act(() => { sources[2]!.emit("hello", { serverTime: new Date().toISOString() }); });
  act(() => { sources[2]!.readyState = 2; sources[2]!.emit("error"); });
  act(() => { vi.advanceTimersByTime(2000); });
  expect(sources).toHaveLength(4);
});

test("le démontage ferme le flux et annule la réouverture prévue", () => {
  const { open, sources } = fakes();
  const view = mount(open);
  act(() => { sources[0]!.readyState = 2; sources[0]!.emit("error"); });
  view.unmount();
  act(() => { vi.advanceTimersByTime(60000); });
  expect(sources).toHaveLength(1);
  expect(sources[0]!.closed).toBe(true);
});
