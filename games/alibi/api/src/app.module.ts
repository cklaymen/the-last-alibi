import { Controller, Get, Module, type DynamicModule, type INestApplication } from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";
import { DEV_PLATFORM_SECRET } from "@party-games/game-sdk";
import { AuthModule } from "./modules/auth/index.js";
import { GameModule } from "./modules/game/index.js";
import { SessionsModule } from "./modules/sessions/index.js";
import { TestingModule } from "./modules/testing/testing.module.js";
import { HttpErrorFilter } from "./shared/http-exception.filter.js";

/** HTTP prefix of the game API (socket path: `/games/alibi/socket.io`, see the gateway). */
export const API_PREFIX = "games/alibi/api";

@Controller()
class HealthController {
  @Get("health")
  public health(): { status: "ok" } {
    return { status: "ok" };
  }
}

export interface AppOptions {
  /** Registers `modules/testing` (test sessions, scenario endpoint). Never enable in production. */
  readonly enableTestApi: boolean;
  /** Shared with the platform: verifies member JWTs and authenticates platform calls (ADR-22). */
  readonly platformSecret: string;
}

/** `PLATFORM_SECRET`, or the fixed dev secret with `ENABLE_TEST_API=1`; refuses to start otherwise. */
export function appOptionsFromEnv(env: NodeJS.ProcessEnv = process.env): AppOptions {
  const enableTestApi = env.ENABLE_TEST_API === "1";
  const platformSecret = env.PLATFORM_SECRET || (enableTestApi ? DEV_PLATFORM_SECRET : undefined);
  if (!platformSecret) throw new Error("PLATFORM_SECRET is required (or ENABLE_TEST_API=1 for dev)");
  return { enableTestApi, platformSecret };
}

/** Settings shared by main.ts and the tests. */
export function configureApp(app: INestApplication): void {
  app.setGlobalPrefix(API_PREFIX);
}

@Module({})
export class AppModule {
  public static forRoot(options: AppOptions): DynamicModule {
    return {
      module: AppModule,
      imports: [
        AuthModule.forRoot(options.platformSecret),
        GameModule,
        SessionsModule,
        ...(options.enableTestApi ? [TestingModule] : []),
      ],
      controllers: [HealthController],
      providers: [{ provide: APP_FILTER, useClass: HttpErrorFilter }],
    };
  }
}
