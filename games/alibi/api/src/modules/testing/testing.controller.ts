import { randomInt, randomUUID } from "node:crypto";
import { Body, Controller, HttpCode, HttpStatus, Inject, Param, Post } from "@nestjs/common";
import { scenarioSchema } from "@mystery-game/contracts";
import {
  createTestSessionRequestSchema,
  setTestRoleRequestSchema,
  type CreateTestSessionResponse,
  type MemberRole,
  type SetTestRoleResponse,
} from "@party-games/game-sdk";
import { AppError } from "../../shared/app-error.js";
import { parseOrThrow } from "../../shared/validation.js";
import { AuthService } from "../auth/index.js";
import { DiceQueue, GameService, TurnClock } from "../game/index.js";
import { SessionsService } from "../sessions/index.js";
import { applyScenario } from "./scenario.js";

/** Test-only endpoints; the module is registered only when ENABLE_TEST_API=1. */
@Controller("testing")
export class TestingController {
  public constructor(
    @Inject(GameService) private readonly games: GameService,
    @Inject(SessionsService) private readonly sessions: SessionsService,
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(DiceQueue) private readonly diceQueue: DiceQueue,
    @Inject(TurnClock) private readonly turnClock: TurnClock,
  ) {}

  /** What the platform would do (dev host, ADR-24): a session with players "Player N" and spectators "Spectator N". */
  @Post("sessions")
  public async createSession(@Body() body: unknown): Promise<CreateTestSessionResponse> {
    const { players, spectators } = parseOrThrow(createTestSessionRequestSchema, body);
    let sessionId: string;
    do sessionId = randomInt(100_000, 1_000_000).toString();
    while (this.games.find(sessionId));
    const member = (role: MemberRole, i: number) => ({
      id: randomUUID(),
      nick: `${role === "player" ? "Player" : "Spectator"} ${i + 1}`,
      role,
    });
    const members = [
      ...Array.from({ length: players }, (_, i) => member("player", i)),
      ...Array.from({ length: spectators }, (_, i) => member("spectator", i)),
    ];
    this.sessions.create(sessionId, members[0]?.id ?? randomUUID());
    for (const m of members) if (m.role === "player") this.sessions.addPlayer(sessionId, m);
    const tokens = await Promise.all(
      members.map(async (m) => ({ ...m, token: await this.auth.sign({ sub: m.id, nick: m.nick, role: m.role, sessionId }) })),
    );
    return { sessionId, tokens };
  }

  /** What the platform does on `role.requested` (dev host): add / remove the player, new token. */
  @Post("sessions/:id/role")
  @HttpCode(HttpStatus.OK)
  public async setRole(@Param("id") id: string, @Body() body: unknown): Promise<SetTestRoleResponse> {
    const { token, role } = parseOrThrow(setTestRoleRequestSchema, body);
    const claims = await this.auth.verifyMember(token);
    if (claims.sessionId !== id) throw new AppError("UNAUTHORIZED");
    if (claims.role !== role) {
      if (role === "player") this.sessions.addPlayer(id, { id: claims.sub, nick: claims.nick });
      else this.sessions.removePlayer(id, claims.sub, "spectate");
    }
    return { token: await this.auth.sign({ sub: claims.sub, nick: claims.nick, role, sessionId: id }) };
  }

  @Post("sessions/:id/scenario")
  @HttpCode(HttpStatus.OK)
  public scenario(@Param("id") id: string, @Body() body: unknown): { ok: true } {
    const scenario = parseOrThrow(scenarioSchema, body);
    const game = applyScenario(this.games.load(id), scenario);
    if (scenario.dice) this.diceQueue.enqueue(id, scenario.dice);
    // A scenario may hand the turn to someone else without a turn event: restart the countdowns.
    if (scenario.timeLimitsMs) this.turnClock.setOverride(id, scenario.timeLimitsMs);
    else if (scenario.activePlayer !== undefined) this.turnClock.reset(id);
    this.games.commit(game);
    return { ok: true };
  }
}
