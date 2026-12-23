import { sameAccount, type NativePolicy } from "./native-policy";

export type NativeClient = {
  ready(): Promise<void>;
  identify(userId: string): void;
  screen(path: string, properties: { caller_kind: "mobile" }): Promise<void>;
  startSessionRecording(resume: boolean): Promise<void>;
  stopSessionRecording(): Promise<void>;
  optOut(): Promise<void>;
  reset(): void;
  shutdown(): Promise<void>;
};

type ActiveClient = {
  config: NativePolicy;
  client: NativeClient;
  identified: boolean;
  screen: string | null;
  recording: boolean;
  replayStarted: boolean;
};

export class NativeAnalytics {
  private active: ActiveClient | undefined;
  private revision = 0;
  private queue = Promise.resolve();

  constructor(private readonly createClient: (config: NativePolicy) => NativeClient) {}

  /** Pause the recorder during an interruption without ending the app visit. */
  pause(): Promise<void> {
    return this.update(this.active?.config ?? null, null);
  }

  update(config: NativePolicy | null, path: string | null): Promise<void> {
    const revision = ++this.revision;
    const current = this.active;
    const replay = config && path !== null && config.replay_paths.includes(path);
    if (current && (!config || !sameAccount(current.config, config))) {
      // End this visit even if a foreground update arrives before the queue drains.
      this.active = undefined;
      const { client } = current;
      const stopped = client.stopSessionRecording().catch(() => {});
      this.queue = this.queue.then(async () => {
        await stopped;
        await client.optOut().catch(() => {});
        try {
          client.reset();
        } finally {
          await client.shutdown().catch(() => {});
        }
      }).catch(() => {});
    } else if (current && config) {
      const consentChanged = config.replay_revision !== current.config.replay_revision;
      if (consentChanged || !config.replay_paths.length) current.replayStarted = false;
      current.config = config;
      if (current.recording && (!replay || consentChanged)) {
        current.recording = false;
        // Stop immediately, then wait for it before resuming the recorder.
        const stopped = current.client.stopSessionRecording().catch(() => {});
        this.queue = this.queue.then(() => stopped);
      }
    }

    this.queue = this.queue.then(async () => {
      if (!config || revision !== this.revision) return;
      const active = this.active ??= {
        config, client: this.createClient(config), identified: false,
        recording: false, replayStarted: false, screen: null,
      };
      await active.client.ready();
      if (revision !== this.revision) return;
      if (!active.identified) {
        active.client.identify(config.user_id);
        active.identified = true;
      }
      const screen = path && config.screen_paths.includes(path) ? path : null;
      if (path !== null && active.screen !== screen) {
        active.screen = screen;
        if (screen) await active.client.screen(screen, { caller_kind: "mobile" });
      }
      if (revision !== this.revision || !replay || active.recording) return;
      const resume = active.replayStarted;
      active.recording = true;
      active.replayStarted = true;
      await active.client.startSessionRecording(resume);
      if (this.active !== active || !active.recording) {
        await active.client.stopSessionRecording();
      }
    }).catch(() => {
      if (this.active) {
        this.active.recording = false;
        void this.active.client.stopSessionRecording().catch(() => {});
      }
    });
    return this.queue;
  }
}
