export interface Installer {
  available(): boolean;
  prompt(): Promise<void>;
  subscribe(listener: () => void): () => void;
}
