import { Global, Module, type DynamicModule } from "@nestjs/common";
import { GAMES_OPTIONS, GamesClient, type GamesOptions } from "./games.client.js";

@Global()
@Module({})
export class GamesModule {
  public static forRoot(options: GamesOptions): DynamicModule {
    return {
      module: GamesModule,
      providers: [{ provide: GAMES_OPTIONS, useValue: options }, GamesClient],
      exports: [GamesClient],
    };
  }
}
