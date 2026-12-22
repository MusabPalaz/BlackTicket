import { HttpException, type ExecutionContext } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { ThrottlerModuleOptions, ThrottlerStorage } from '@nestjs/throttler';
import { ApiKeyScope } from '@black-ticket/shared';
import { describe, expect, it, vi } from 'vitest';
import type { ApiKeysService } from '../../modules/apikeys/apikeys.service';
import type { AppEnv } from '../config/env.config';
import { RequireApiKeyScopes } from '../decorators/api-key.decorators';
import { AddressThrottlerGuard } from './address-throttler.guard';
import { ApiKeyGuard } from './api-key.guard';

const LIMITS = {
  RATE_LIMIT_GLOBAL_PER_MIN: 3,
  RATE_LIMIT_INGEST_PER_MIN: 5,
  RATE_LIMIT_SCIM_PER_MIN: 8,
};

class Ingest {}
class Scim {}
class Cases {}
RequireApiKeyScopes(ApiKeyScope.INGEST_WRITE)(Ingest);
RequireApiKeyScopes(ApiKeyScope.SCIM_MANAGE)(Scim);

function context(controller: object, key: string | null, ip = '198.51.100.4'): ExecutionContext {
  const response = { header: () => undefined };
  return {
    getHandler: () => () => undefined,
    getClass: () => controller,
    switchToHttp: () => ({
      getRequest: () => ({ ip, headers: key ? { 'x-api-key': key } : {} }),
      getResponse: () => response,
    }),
  } as unknown as ExecutionContext;
}

function guard() {
  const resolve = vi.fn(async (value: string) =>
    value.startsWith('good') ? { id: value, scopes: Object.values(ApiKeyScope) } : null,
  );
  const config = { get: (key: keyof typeof LIMITS) => LIMITS[key] };
  const subject = new ApiKeyGuard(
    { resolve, touch: async () => undefined } as unknown as ApiKeysService,
    config as unknown as ConfigService<AppEnv, true>,
    new Reflector(),
  );
  const send = async (...args: Parameters<typeof context>) => {
    try {
      await subject.canActivate(context(...args));
      return 200;
    } catch (error) {
      if (error instanceof HttpException) return error.getStatus();
      throw error;
    }
  };
  return { send, resolve };
}

describe('ApiKeyGuard', () => {
  it('gives each key its own allowance, whatever address they share', async () => {
    const { send } = guard();
    for (const key of ['good-a', 'good-b']) {
      const answers: number[] = [];
      for (let i = 0; i < 6; i += 1) answers.push(await send(Ingest, key));
      expect(answers).toEqual([200, 200, 200, 200, 200, 429]);
    }
  });

  it('gives a directory sync the SCIM allowance', async () => {
    const { send } = guard();
    const answers: number[] = [];
    for (let i = 0; i < 9; i += 1) answers.push(await send(Scim, 'good-scim'));
    expect(answers.filter((status) => status === 200)).toHaveLength(8);
    expect(answers.at(-1)).toBe(429);
  });

  it('stops looking keys up for an address that keeps sending bad ones', async () => {
    const { send, resolve } = guard();
    const answers = [
      await send(Ingest, null),
      await send(Ingest, 'bad-1'),
      await send(Ingest, 'bad-2'),
      await send(Ingest, 'bad-3'),
    ];
    expect(answers).toEqual([401, 401, 401, 429]);
    expect(resolve).toHaveBeenCalledTimes(2);
    expect(await send(Ingest, 'good-a', '203.0.113.7')).toBe(200);
  });
});

describe('AddressThrottlerGuard', () => {
  it('counts what people call and leaves API-key endpoints to their own guard', async () => {
    const increment = vi.fn(async () => ({
      totalHits: 1,
      timeToExpire: 60,
      isBlocked: false,
      timeToBlockExpire: 0,
    }));
    const options: ThrottlerModuleOptions = [{ name: 'global', ttl: 60_000, limit: 3 }];
    const storage = { increment } as unknown as ThrottlerStorage;
    const subject = new AddressThrottlerGuard(options, storage, new Reflector());
    await subject.onModuleInit();

    await subject.canActivate(context(Ingest, 'good-a'));
    await subject.canActivate(context(Scim, 'good-a'));
    expect(increment).not.toHaveBeenCalled();

    await subject.canActivate(context(Cases, null));
    expect(increment).toHaveBeenCalledTimes(1);
  });
});
