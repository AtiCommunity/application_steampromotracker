import { expect, test } from "vitest";
import { isAllowedPushEndpoint } from "../src/push/endpoints.ts";

test.each([
  "https://fcm.googleapis.com/fcm/send/abc",
  "https://updates.push.services.mozilla.com/wpush/v2/abc",
  "https://web.push.apple.com/abc",
  "https://wns2-par02p.notify.windows.com/w/?token=abc",
])("service admis : %s", (url) => expect(isAllowedPushEndpoint(url)).toBe(true));

test.each([
  "http://fcm.googleapis.com/x", "https://localhost/x", "https://127.0.0.1/x", "https://[::1]/x",
  "https://fcm.googleapis.com.autre.test/x", "https://autrepush.apple.com/x", "https://push.apple.com.autre.test/x",
  "https://utilisateur@fcm.googleapis.com/x", "https://u:p@fcm.googleapis.com/x",
  "https://fcm.googleapis.com:8443/x", "https://notify.windows.com.autre.test/x",
  "https://autre.test/?u=https://fcm.googleapis.com/", "pas une adresse", "",
])("refusé : %s", (url) => expect(isAllowedPushEndpoint(url)).toBe(false));
