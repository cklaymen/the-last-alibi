import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Query,
} from "@nestjs/common";
import type { ReplayResponse } from "@mystery-game/contracts";
import {
  addPlayerRequestSchema,
  createSessionRequestSchema,
  removeReasonSchema,
  sessionEventSchema,
} from "@party-games/game-sdk";
import { parseOrThrow } from "../../shared/validation.js";
import { AuthService, bearerToken } from "../auth/index.js";
import { SessionsService } from "./sessions.service.js";

type Ok = { ok: true };
const OK: Ok = { ok: true };

/** Session API of `@party-games/game-sdk`; all but the replay are platform-only (bearer PLATFORM_SECRET). */
@Controller("sessions")
export class SessionsController {
  public constructor(
    @Inject(SessionsService) private readonly sessions: SessionsService,
    @Inject(AuthService) private readonly auth: AuthService,
  ) {}

  @Post()
  public create(@Headers("authorization") authorization: string | undefined, @Body() body: unknown): Ok {
    this.auth.assertPlatform(authorization);
    const { sessionId, hostId } = parseOrThrow(createSessionRequestSchema, body);
    this.sessions.create(sessionId, hostId);
    return OK;
  }

  @Post(":id/players")
  @HttpCode(HttpStatus.OK)
  public addPlayer(
    @Headers("authorization") authorization: string | undefined,
    @Param("id") id: string,
    @Body() body: unknown,
  ): Ok {
    this.auth.assertPlatform(authorization);
    this.sessions.addPlayer(id, parseOrThrow(addPlayerRequestSchema, body));
    return OK;
  }

  @Delete(":id/players/:playerId")
  public removePlayer(
    @Headers("authorization") authorization: string | undefined,
    @Param("id") id: string,
    @Param("playerId") playerId: string,
    @Query("reason") reason: unknown,
  ): Ok {
    this.auth.assertPlatform(authorization);
    this.sessions.removePlayer(id, playerId, parseOrThrow(removeReasonSchema, reason));
    return OK;
  }

  @Post(":id/events")
  @HttpCode(HttpStatus.OK)
  public event(
    @Headers("authorization") authorization: string | undefined,
    @Param("id") id: string,
    @Body() body: unknown,
  ): Ok {
    this.auth.assertPlatform(authorization);
    this.sessions.apply(id, parseOrThrow(sessionEventSchema, body));
    return OK;
  }

  /** Bearer = the member's game JWT (not the platform secret). */
  @Get(":id/replay")
  public replay(
    @Headers("authorization") authorization: string | undefined,
    @Param("id") id: string,
  ): Promise<ReplayResponse> {
    return this.sessions.replay(id, bearerToken(authorization));
  }
}
