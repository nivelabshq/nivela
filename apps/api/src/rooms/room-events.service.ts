import { Injectable, type MessageEvent } from '@nestjs/common';
import { interval, map, merge, Observable, startWith, Subject } from 'rxjs';

/** Seconds between keep-alive comments, below the idle timeout of proxies and Azure's ingress. */
const HEARTBEAT_MS = 15_000;

/**
 * In-memory notifications of room changes, sent to clients as server-sent events.
 * Events carry no data: clients refetch the room with their own identity, so nothing private travels here.
 * The API runs as a single replica (see `infra/azure/up.sh`), so memory is enough.
 */
@Injectable()
export class RoomEventsService {
  private readonly channels = new Map<string, Subject<void>>();

  /** Tells every client watching the room that it changed. */
  notify(code: string) {
    this.channels.get(code)?.next();
  }

  /** Stream for one room: an `update` on connect and after every change, plus a periodic `ping`. */
  stream(code: string): Observable<MessageEvent> {
    let channel = this.channels.get(code);
    if (!channel) {
      channel = new Subject<void>();
      this.channels.set(code, channel);
    }
    const updates = channel.pipe(
      startWith(undefined),
      map((): MessageEvent => ({ type: 'update', data: '' })),
    );
    const pings = interval(HEARTBEAT_MS).pipe(map((): MessageEvent => ({ type: 'ping', data: '' })));
    return new Observable<MessageEvent>((subscriber) => {
      const subscription = merge(updates, pings).subscribe(subscriber);
      return () => {
        subscription.unsubscribe();
        // Drop the channel when the last client leaves.
        if (channel && !channel.observed) this.channels.delete(code);
      };
    });
  }
}
