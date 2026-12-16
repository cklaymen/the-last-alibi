import { Global, Module, type DynamicModule } from "@nestjs/common";
import { AuthService, PLATFORM_SECRET } from "./auth.service.js";

@Global()
@Module({})
export class AuthModule {
  public static forRoot(platformSecret: string): DynamicModule {
    return {
      module: AuthModule,
      providers: [{ provide: PLATFORM_SECRET, useValue: platformSecret }, AuthService],
      exports: [AuthService],
    };
  }
}
