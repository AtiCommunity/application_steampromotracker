import { expect, test } from "vitest";
import { platformOf } from "../src/device/platform.ts";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Version/17.4 Mobile/15E148 Safari/604.1";
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36";
const LINUX = "Mozilla/5.0 (X11; Linux x86_64; rv:130.0) Gecko/20100101 Firefox/130.0";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.4 Safari/605.1.15";

test("iPhone, Android et ordinateur", () => {
  expect(platformOf({ agent: IPHONE, touchPoints: 5, standalone: false })).toEqual({ platform: "ios", installed: false });
  expect(platformOf({ agent: ANDROID, touchPoints: 5, standalone: true })).toEqual({ platform: "android", installed: true });
  expect(platformOf({ agent: LINUX, touchPoints: 0, standalone: false })).toEqual({ platform: "desktop", installed: false });
});

test("un iPad récent se présente comme un Mac mais a un écran tactile", () => {
  expect(platformOf({ agent: MAC, touchPoints: 5, standalone: false }).platform).toBe("ios");
  expect(platformOf({ agent: MAC, touchPoints: 0, standalone: false }).platform).toBe("desktop");
});
