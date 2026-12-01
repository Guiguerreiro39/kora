import type { MiddlewareHandler } from "hono";
import type { HonoConfigType, Store } from "hono-rate-limiter";

import type {
  RateLimitConsumeResult,
  RateLimiterMiddlewareOptions,
  RateLimiterPort,
  RateLimitPolicy,
  RateLimitTier,
} from "@/core/ports/rate-limit";
import type { AppBindings } from "@/core/types";
import { MemoryStore, rateLimiter } from "hono-rate-limiter";

import { RateLimitError } from "@/core/errors";

interface StoredBucket {
  tier: RateLimitTier;
  store: Store<AppBindings>;
  initialized: boolean;
}

interface StoreBackedOptions {
  createStore: (tier: RateLimitTier) => Store<AppBindings>;
}

class StoreBackedRateLimiter implements RateLimiterPort {
  private readonly stores = new Map<string, StoredBucket>();
  private readonly createStore: (tier: RateLimitTier) => Store<AppBindings>;

  constructor(options: StoreBackedOptions) {
    this.createStore = options.createStore;
  }

  private getBucket(tier: RateLimitTier, windowMs: number, initOnCreate: boolean): StoredBucket {
    const mapKey = `${tier}:${windowMs}`;
    let bucket = this.stores.get(mapKey);
    if (!bucket) {
      bucket = {
        tier,
        store: this.createStore(tier),
        initialized: false,
      };
      this.stores.set(mapKey, bucket);
    }

    if (initOnCreate && !bucket.initialized) {
      bucket.store.init?.({ windowMs } as HonoConfigType<AppBindings>);
      bucket.initialized = true;
    }

    return bucket;
  }

  async consume(policy: RateLimitPolicy, key: string): Promise<RateLimitConsumeResult> {
    const bucket = this.getBucket(policy.tier, policy.windowMs, true);
    const info = await bucket.store.increment(key);
    const allowed = info.totalHits <= policy.limit;
    const remaining = Math.max(policy.limit - info.totalHits, 0);

    return {
      allowed,
      limit: policy.limit,
      remaining,
      resetTime: info.resetTime,
    };
  }

  middleware(options: RateLimiterMiddlewareOptions): MiddlewareHandler<AppBindings> {
    const bucket = this.getBucket(options.tier, options.windowMs, false);

    const wrappedStore: Store<AppBindings> = {
      localKeys: bucket.store.localKeys,
      prefix: bucket.store.prefix,
      init: (config) => {
        bucket.store.init?.(config);
        bucket.initialized = true;
      },
      get: bucket.store.get ? key => bucket.store.get!(key) : undefined,
      increment: key => bucket.store.increment(key),
      decrement: key => bucket.store.decrement(key),
      resetKey: key => bucket.store.resetKey(key),
      shutdown: bucket.store.shutdown ? () => bucket.store.shutdown!() : undefined,
    };

    const limiter = rateLimiter<AppBindings>({
      windowMs: options.windowMs,
      limit: options.limit,
      standardHeaders: "draft-7",
      keyGenerator: options.keyGenerator,
      skip: () => false,
      store: wrappedStore,
      handler: () => {
        throw new RateLimitError("Too many requests");
      },
    });

    return async (c, next) => {
      if (options.skip && (await options.skip(c))) {
        return next();
      }

      return limiter(c, next);
    };
  }

  async resetKey(tier: RateLimitTier, key: string): Promise<void> {
    for (const bucket of this.stores.values()) {
      if (bucket.tier !== tier) {
        continue;
      }
      await bucket.store.resetKey(key);
    }
  }

  readonly close = async (): Promise<void> => {
    for (const bucket of this.stores.values()) {
      await bucket.store.shutdown?.();
    }
    this.stores.clear();
  };
}

export type MemoryRateLimiterAdapterOptions = Record<string, never>;

export class MemoryRateLimiterAdapter extends StoreBackedRateLimiter {
  constructor(_options?: MemoryRateLimiterAdapterOptions) {
    super({
      createStore: () => new MemoryStore<AppBindings>(),
    });
  }
}
