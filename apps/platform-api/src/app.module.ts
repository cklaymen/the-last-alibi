import { Controller, Get, Module, type DynamicModule, type INestApplication } from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";
import { DEV_PLATFORM_SECRET } from "@party-games/game-sdk";
import { gameIds, type GameId } from "@party-games/platform-contracts";
import { GamesModule } from "./modules/games/index.js";
import { PublicRoomsModule } from "./modules/public-rooms/index.js";
import { RoomsModule } from "./modules/rooms/index.js";
import { HttpErrorFilter } from "./shared/http-exception.filter.js";

/** HTTP prefix of the platform API (the room socket uses the default path `/socket.io`). */
export const API_PREFIX = "api";

@Controller()
class HealthController {
  @Get("health")
  public health(): { status: "ok" } {
    return { status: "ok" };
  }
}

export interface AppOptions {
  /** Signs member JWTs and authenticates calls to the game APIs (ADR-22). */
  readonly platformSecret: string;
  /** Base URL of each game API. */
  readonly gameApiUrls: Readonly<Record<GameId, string>>;
}

/**
 * `PLATFORM_SECRET` (with `ENABLE_TEST_API=1` the fixed dev secret is the fallback; refuses to
 * start otherwise) and `GAME_API_URL_<ID>` per game (default `http://localhost:3000`).
 */
export function appOptionsFromEnv(env: NodeJS.ProcessEnv = process.env): AppOptions {
  const platformSecret = env.PLATFORM_SECRET || (env.ENABLE_TEST_API === "1" ? DEV_PLATFORM_SECRET : undefined);
  if (!platformSecret) throw new Error("PLATFORM_SECRET is required (or ENABLE_TEST_API=1 for dev)");
  const gameApiUrls = Object.fromEntries(
    gameIds.map((id) => [id, env[`GAME_API_URL_${id.toUpperCase()}`] || "http://localhost:3000"]),
  ) as Record<GameId, string>;
  return { platformSecret, gameApiUrls };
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
        GamesModule.forRoot({ platformSecret: options.platformSecret, apiUrls: options.gameApiUrls }),
        RoomsModule,
        PublicRoomsModule,
      ],
      controllers: [HealthController],
      providers: [{ provide: APP_FILTER, useClass: HttpErrorFilter }],
    };
  }
}
