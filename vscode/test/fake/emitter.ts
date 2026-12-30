type Listener<T> = (event: T) => unknown;

export class Emitter<T> {
  private readonly listeners = new Set<Listener<T>>();

  public readonly event = (listener: Listener<T>): { dispose: () => void } => {
    this.listeners.add(listener);
    return {
      dispose: (): void => {
        this.listeners.delete(listener);
      },
    };
  };

  public async fire(event: T): Promise<void> {
    for (const listener of this.listeners) {
      await listener(event);
    }
  }
}

export class EventEmitter<T> extends Emitter<T> {}
