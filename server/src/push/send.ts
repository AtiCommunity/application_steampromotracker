export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PushSender {
  send(subscription: PushTarget, payload: string): Promise<"sent" | "gone" | "failed">;
}
