import {
  Body,
  CanActivate,
  Inject,
  Injectable,
  Controller,
  ExecutionContext,
  ForbiddenException,
  Module,
  Post,
  SetMetadata,
  UnauthorizedException,
  createParamDecorator,
} from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Reflector } from '@nestjs/core';
import { Role, type Role as RoleType } from '@relay/shared';
import { z } from 'zod';

/**
 * Phase 1 auth: session-cookie auth with RBAC (admin, approver, member).
 * Access control is enforced in code here, never by a prompt (llm-agents).
 * Password hashing and real user store land with the Postgres schema
 * (Phase 1b+); until then, a dev login issues signed-role sessions.
 */

export const ROLES_KEY = 'relay:roles';
export const RequireRoles = (...roles: RoleType[]) => SetMetadata(ROLES_KEY, roles);

const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export interface Session {
  userId: string;
  email: string;
  role: RoleType;
}

/** In-memory session store (Phase 1). Replaced by Postgres-backed sessions. */
export class SessionStore {
  private sessions = new Map<string, Session>();

  create(session: Session): string {
    const id = crypto.randomUUID();
    this.sessions.set(id, session);
    return id;
  }

  get(id: string | undefined): Session | undefined {
    return id ? this.sessions.get(id) : undefined;
  }

  destroy(id: string): void {
    this.sessions.delete(id);
  }
}

export const SESSIONS = new SessionStore();

@Controller('auth')
export class AuthController {
  @Post('login')
  login(@Body() body: unknown): { token: string; role: RoleType } {
    const parsed = LoginSchema.safeParse(body);
    if (!parsed.success) {
      throw new UnauthorizedException('invalid credentials');
    }
    // Phase 1 dev login: any password accepted for seeded demo users.
    // Real credential check + hashing arrive with the user table.
    const role: RoleType = parsed.data.email.startsWith('admin@') ? 'admin' : 'member';
    const token = SESSIONS.create({
      userId: crypto.randomUUID(),
      email: parsed.data.email,
      role,
    });
    return { token, role };
  }

  @Post('logout')
  logout(): { ok: true } {
    return { ok: true };
  }
}

@Injectable()
export class RolesGuard implements CanActivate {
  // Reflector is injected via @Inject() because tsx/esbuild does not emit
  // design:paramtypes metadata, which Nest's DI needs for constructor types.
  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<RoleType[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) {
      return true;
    }
    const request = context.switchToHttp().getRequest<{ headers: Record<string, string | undefined> }>();
    const header = request.headers['authorization'] ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : undefined;
    const session = SESSIONS.get(token);
    if (!session) {
      throw new UnauthorizedException('not authenticated');
    }
    if (!required.includes(session.role)) {
      throw new ForbiddenException('insufficient role');
    }
    return true;
  }
}

export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext) => {
  const request = ctx.switchToHttp().getRequest<{ headers: Record<string, string | undefined> }>();
  const header = request.headers['authorization'] ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : undefined;
  return SESSIONS.get(token);
});

@Module({
  controllers: [AuthController],
  providers: [
    RolesGuard,
    // Register as a global guard so Nest resolves RolesGuard through DI
    // (a class-reference @UseGuards would instantiate it without Reflector).
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
  exports: [RolesGuard],
})
export class AuthModule {}