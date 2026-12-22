import { type ExecutionContext, Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { API_KEY_SCOPES_KEY } from '../decorators/api-key.decorators';

/**
 * The global limit per address, for everything a person calls.
 *
 * Endpoints that take an API key are left to ApiKeyGuard, which counts per key.
 * Counting them here as well would cap the directory sync at half of its own
 * limit, and make every SIEM behind one address share a single allowance.
 */
@Injectable()
export class AddressThrottlerGuard extends ThrottlerGuard {
  protected override async shouldSkip(context: ExecutionContext): Promise<boolean> {
    const scopes = this.reflector.getAllAndOverride<unknown[]>(API_KEY_SCOPES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    return Boolean(scopes?.length);
  }
}
