import { expect, test, vi } from "vitest";
import { createInstaller } from "../src/device/install.ts";

function invite() {
  const prompt = vi.fn(async () => {});
  const event = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), { prompt });
  return { event, prompt };
}

test("rien à proposer tant que le navigateur n'a pas envoyé d'invitation", async () => {
  const installer = createInstaller(new EventTarget(), () => false);
  expect(installer.available()).toBe(false);
  await installer.prompt();
});

test("l'invitation est retenue, annoncée, et ne sert qu'une fois", async () => {
  const target = new EventTarget();
  const installer = createInstaller(target, () => false);
  const heard = vi.fn();
  installer.subscribe(heard);
  const { event, prompt } = invite();
  target.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(true);
  expect(installer.available()).toBe(true);
  expect(heard).toHaveBeenCalledTimes(1);
  await installer.prompt();
  expect(prompt).toHaveBeenCalledTimes(1);
  expect(installer.available()).toBe(false);
  expect(heard).toHaveBeenCalledTimes(2);
  await installer.prompt();
  expect(prompt).toHaveBeenCalledTimes(1);
});

test("indisponible dans l'application installée, et après appinstalled", () => {
  const target = new EventTarget();
  const installed = createInstaller(target, () => true);
  const tab = createInstaller(target, () => false);
  target.dispatchEvent(invite().event);
  expect(installed.available()).toBe(false);
  expect(tab.available()).toBe(true);
  target.dispatchEvent(new Event("appinstalled"));
  expect(tab.available()).toBe(false);
});

test("après désabonnement, plus d'annonce", () => {
  const target = new EventTarget();
  const installer = createInstaller(target, () => false);
  const heard = vi.fn();
  installer.subscribe(heard)();
  target.dispatchEvent(invite().event);
  expect(heard).not.toHaveBeenCalled();
});
