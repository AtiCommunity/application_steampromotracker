import { describe, expect, it } from "vitest";
import { EventHub, type LiveEvent } from "../src/events/hub.ts";

const collected: LiveEvent = { type: "collected" };
const mine = () => { const got: LiveEvent[] = []; return { got, listener: (e: LiveEvent) => void got.push(e) }; };

describe("EventHub", () => {
  it("un signal global atteint tous les abonnés", () => {
    const hub = new EventHub(); const a = mine(); const b = mine(); const v = mine();
    hub.subscribe(a.listener, 1); hub.subscribe(b.listener, 2); hub.subscribe(v.listener, null);
    hub.publish(collected);
    expect([a.got.length, b.got.length, v.got.length]).toEqual([1, 1, 1]);
  });
  it("un signal de compte n'atteint que ce compte", () => {
    const hub = new EventHub(); const a = mine(); const b = mine();
    hub.subscribe(a.listener, 1); hub.subscribe(b.listener, 2);
    hub.publish(collected, 1);
    expect([a.got.length, b.got.length]).toEqual([1, 0]);
  });
  it("un visiteur ne reçoit pas les signaux de compte", () => {
    const hub = new EventHub(); const v = mine();
    hub.subscribe(v.listener, null);
    hub.publish(collected, 1);
    expect(v.got).toEqual([]);
  });
  it("se désabonner arrête la livraison et fait baisser size", () => {
    const hub = new EventHub(); const a = mine();
    const off = hub.subscribe(a.listener, 1);
    expect(hub.size).toBe(1);
    off();
    hub.publish(collected);
    expect(hub.size).toBe(0);
    expect(a.got).toEqual([]);
  });
  it("un abonné qui lève une erreur ne bloque pas les autres", () => {
    const hub = new EventHub(); const b = mine();
    hub.subscribe(() => { throw new Error("boum"); }, 1); hub.subscribe(b.listener, 1);
    hub.publish(collected);
    expect(b.got.length).toBe(1);
  });
  it("closeAll vide la liste et prévient chaque abonné", () => {
    const hub = new EventHub(); let closed = 0;
    hub.subscribe(() => {}, 1, { onClose: () => { closed++; } });
    hub.closeAll();
    expect(hub.size).toBe(0);
    expect(closed).toBe(1);
  });
  it("exceptOrigin exclut le flux d'origine", () => {
    const hub = new EventHub(); const a = mine(); const b = mine();
    hub.subscribe(a.listener, 1, { originId: "page-a" }); hub.subscribe(b.listener, 1, { originId: "page-b" });
    hub.publish({ type: "account", scope: "marks" }, 1, "page-a");
    expect([a.got.length, b.got.length]).toEqual([0, 1]);
  });
});
